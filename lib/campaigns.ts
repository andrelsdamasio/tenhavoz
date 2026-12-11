import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Campaign, SendMode, TemplateId, CampaignDuration } from "@/lib/types";
import { generateSlug, isReservedSlug, sanitizeSlug } from "@/lib/slug";

export interface CreateCampaignInput {
  title: string;
  subtitle?: string | null;
  manifestText: string;
  subject: string;
  recipients: string[];
  sendMode: SendMode;
  driveLink: string | null;
  templateId: TemplateId;
  /** Slug desejado pelo usuário (será saneado). Se vazio, é derivado do título. */
  slug?: string;
  /** Cor hex escolhida para a template; null/undefined = cor padrão. */
  themeColor?: string | null;
  /** Renovação: a campanha que esta renova (ela assume o link dela ao publicar). */
  renewsCampaignId?: string | null;
}

const UNIQUE_VIOLATION = "23505";

/**
 * Reserva o slug já na criação do rascunho (não só na publicação), pra o
 * usuário ver e poder personalizar o link curto antes mesmo de pagar. Se o
 * slug desejado já estiver em uso, cai para um slug com sufixo aleatório em
 * vez de falhar — o usuário nunca perde o rascunho por causa de um link
 * duplicado.
 */
export async function createDraftCampaign(
  supabase: SupabaseClient<Database>,
  userId: string,
  input: CreateCampaignInput
): Promise<Campaign> {
  const desiredRaw = sanitizeSlug(input.slug || input.title) || sanitizeSlug(input.title);
  const desiredSlug =
    desiredRaw && !isReservedSlug(desiredRaw) ? desiredRaw : generateSlug(input.title);

  const baseRow = {
    user_id: userId,
    title: input.title,
    subtitle: input.subtitle ?? null,
    manifest_text: input.manifestText,
    subject: input.subject,
    recipients: input.recipients,
    send_mode: input.sendMode,
    drive_link: input.driveLink,
    template_id: input.templateId,
    theme_color: input.themeColor ?? null,
    status: "draft" as const,
    ...(input.renewsCampaignId ? { renews_campaign_id: input.renewsCampaignId } : {}),
  };

  const { data, error } = await supabase
    .from("campaigns")
    .insert({ ...baseRow, slug: desiredSlug })
    .select()
    .single();

  if (!error) return data;

  if (error.code !== UNIQUE_VIOLATION) throw error;

  // Slug já estava em uso — tenta de novo com um sufixo aleatório.
  const { data: retryData, error: retryError } = await supabase
    .from("campaigns")
    .insert({ ...baseRow, slug: generateSlug(input.title) })
    .select()
    .single();

  if (retryError) throw retryError;
  return retryData;
}

export async function listCampaignsForUser(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<Campaign[]> {
  const { data, error } = await supabase
    .from("campaigns")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data ?? [];
}

const EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Campanhas só podem ser editadas até 24h depois de criadas. */
export function isCampaignEditable(campaign: Campaign): boolean {
  return Date.now() - new Date(campaign.created_at).getTime() < EDIT_WINDOW_MS;
}

export async function getCampaignForOwner(
  supabase: SupabaseClient<Database>,
  campaignId: string
): Promise<Campaign | null> {
  const { data, error } = await supabase
    .from("campaigns")
    .select("*")
    .eq("id", campaignId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

/**
 * Exclui a campanha do usuário logado. A policy de RLS já restringe isso a
 * `auth.uid() = user_id`, mas o filtro extra por userId aqui é defesa a
 * mais — e faz o delete simplesmente não afetar nada (0 linhas) se o
 * chamador de alguma forma passar um campaignId de outra pessoa, em vez de
 * um erro. Pagamentos associados somem junto (on delete cascade na tabela
 * payments) — é uma exclusão permanente, sem confirmação adicional além da
 * que a UI já pede antes de chamar isto.
 */
export async function deleteCampaign(
  supabase: SupabaseClient<Database>,
  campaignId: string,
  userId: string
): Promise<void> {
  const { error } = await supabase
    .from("campaigns")
    .delete()
    .eq("id", campaignId)
    .eq("user_id", userId);

  if (error) throw error;
}

export interface UpdateCampaignInput {
  title: string;
  subtitle?: string | null;
  manifestText: string;
  subject: string;
  recipients: string[];
  sendMode: SendMode;
  driveLink: string | null;
  templateId: TemplateId;
  slug: string;
  themeColor?: string | null;
}

/**
 * Atualiza uma campanha já existente (rascunho ou publicada), dentro da
 * janela de edição de 24h checada pelo chamador (`isCampaignEditable`). Ao
 * contrário de `createDraftCampaign`, um slug já em uso aqui não recebe um
 * sufixo aleatório automaticamente — a pessoa está escolhendo esse link de
 * propósito, então preferimos devolver um erro claro a trocar o link por
 * baixo dos panos.
 */
export async function updateCampaign(
  supabase: SupabaseClient<Database>,
  campaignId: string,
  userId: string,
  input: UpdateCampaignInput
): Promise<Campaign> {
  const slug = sanitizeSlug(input.slug || input.title) || sanitizeSlug(input.title);

  const { data, error } = await supabase
    .from("campaigns")
    .update({
      title: input.title,
      subtitle: input.subtitle ?? null,
      manifest_text: input.manifestText,
      subject: input.subject,
      recipients: input.recipients,
      send_mode: input.sendMode,
      drive_link: input.driveLink,
      template_id: input.templateId,
      theme_color: input.themeColor ?? null,
      slug,
    })
    .eq("id", campaignId)
    .eq("user_id", userId)
    .select()
    .single();

  if (error) {
    if (error.code === UNIQUE_VIOLATION) {
      throw new Error("SLUG_TAKEN");
    }
    throw error;
  }

  return data;
}

export async function getPublishedCampaignBySlug(
  supabase: SupabaseClient<Database>,
  slug: string
): Promise<Campaign | null> {
  const { data, error } = await supabase
    .from("campaigns")
    .select("*")
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();

  if (error) throw error;
  return data;
}

export interface PublishResult {
  campaign: Campaign;
  /** false só na primeira vez que esta campanha é publicada — usado pra
   * decidir se um cupom associado ao pagamento deve ser resgatado (contador
   * incrementado), evitando contar duas vezes um reenvio de webhook. */
  alreadyPublished: boolean;
}

/**
 * Só ponto do sistema que publica uma campanha. É idempotente de propósito:
 * webhooks de pagamento podem reenviar o mesmo evento (retry do Stripe /
 * Mercado Pago), então publicar duas vezes não pode gerar dois slugs.
 */
export async function publishCampaignAfterConfirmedPayment(
  admin: SupabaseClient<Database>,
  campaignId: string
): Promise<PublishResult> {
  const { data: campaign, error: fetchError } = await admin
    .from("campaigns")
    .select("*")
    .eq("id", campaignId)
    .single();

  if (fetchError) throw fetchError;

  if (campaign.status === "published" && campaign.slug) {
    return { campaign, alreadyPublished: true };
  }

  const expiresAt = campaign.duration_hours
    ? new Date(Date.now() + campaign.duration_hours * 60 * 60 * 1000).toISOString()
    : null;

  // Renovação: troca o link com a versão anterior e publica, tudo no banco
  // numa transação só (ver supabase/migrations/0026_campaign_renewals.sql).
  if (campaign.renews_campaign_id && campaign.slug) {
    const { error: renewError } = await admin.rpc("publish_campaign_renewal", {
      p_new: campaignId,
      p_expires_at: expiresAt,
    });
    if (renewError) throw renewError;
    const { data: renewed, error: renewedError } = await admin
      .from("campaigns")
      .select("*")
      .eq("id", campaignId)
      .single();
    if (renewedError) throw renewedError;
    return { campaign: renewed, alreadyPublished: false };
  }

  const slug = campaign.slug ?? generateSlug(campaign.title);

  const { data: updated, error: updateError } = await admin
    .from("campaigns")
    .update({ status: "published", slug, expires_at: expiresAt })
    .eq("id", campaignId)
    .select()
    .single();

  if (updateError) throw updateError;
  return { campaign: updated, alreadyPublished: false };
}

/**
 * Grava o prazo escolhido (72h ou 7 dias) antes de ir pro checkout — a
 * expiração de verdade (expires_at) só é calculada quando a campanha é
 * publicada de fato, em publishCampaignAfterConfirmedPayment.
 */
export async function setCampaignDuration(
  supabase: SupabaseClient<Database>,
  campaignId: string,
  userId: string,
  durationHours: CampaignDuration
): Promise<void> {
  const { error } = await supabase
    .from("campaigns")
    .update({ duration_hours: durationHours })
    .eq("id", campaignId)
    .eq("user_id", userId);

  if (error) throw error;
}

export function isCampaignExpired(campaign: Campaign): boolean {
  return !!campaign.expires_at && new Date(campaign.expires_at).getTime() < Date.now();
}

/**
 * A versão publicada mais nova desta campanha (renovações), ou null se ela
 * mesma é a mais nova. A página pública usa para levar o link antigo à versão
 * que está no ar.
 */
export async function getNewestVersion(
  admin: SupabaseClient<Database>,
  campaignId: string
): Promise<{ id: string; slug: string | null } | null> {
  const { data, error } = await admin.rpc("campaign_newest_version", { p_id: campaignId });
  if (error) throw error;
  return data?.[0] ?? null;
}

/**
 * Cria um rascunho novo com o mesmo conteúdo de uma campanha existente
 * (duplicar ou renovar uma encerrada). O rascunho recebe o mesmo nome-base
 * com sufixo, via createDraftCampaign. Na renovação (renew), a cópia guarda
 * de qual campanha veio e, quando o pagamento confirma, assume o link dela
 * (publishCampaignAfterConfirmedPayment): o link e o número continuam.
 */
export async function duplicateCampaign(
  supabase: SupabaseClient<Database>,
  userId: string,
  source: Campaign,
  options: { renew?: boolean } = {}
): Promise<Campaign> {
  return createDraftCampaign(supabase, userId, {
    title: source.title,
    subtitle: source.subtitle,
    manifestText: source.manifest_text,
    subject: source.subject,
    recipients: source.recipients,
    sendMode: source.send_mode,
    driveLink: source.drive_link,
    templateId: source.template_id,
    slug: source.slug ?? undefined,
    themeColor: source.theme_color,
    renewsCampaignId: options.renew ? source.id : null,
  });
}
