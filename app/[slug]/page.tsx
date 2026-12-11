import { findInvalidEmails, isValidEmailAddress } from "@/lib/email-address";
import AdSlot from "@/components/AdSlot";
import { getAdToShow } from "@/lib/ad-display";
import CreateYourOwnLink from "@/components/CreateYourOwnLink";
import CampaignShareInvite from "@/components/CampaignShareInvite";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { createPublicClient } from "@/lib/supabase/public";
import { getNewestVersion, getPublishedCampaignBySlug, isCampaignExpired } from "@/lib/campaigns";
import { getLineageStats } from "@/lib/events";
import CampaignClickCounter from "@/components/CampaignClickCounter";
import ExpiredCampaign from "@/components/ExpiredCampaign";
import { buildMailtoUrl, withDriveLink } from "@/lib/mailto";
import { parseDriveLink } from "@/lib/campaign-input";
import { getTemplateComponent } from "@/components/templates";
import ViewTracker from "@/components/ViewTracker";
import CommentsSection from "@/components/CommentsSection";
import { createAdminClient } from "@/lib/supabase/admin";
import { listComments, type PublicComment } from "@/lib/comments";

export const revalidate = 60;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://tenhavoz.com.br";

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const supabase = createPublicClient();
  const campaign = await getPublishedCampaignBySlug(supabase, slug);

  if (!campaign) return {};

  const description = (campaign.subtitle ?? campaign.manifest_text).slice(0, 160);

  return {
    title: campaign.title,
    description,
    // O layout raiz já define openGraph/twitter com o título e a descrição
    // fixos do site ("TenhaVoz") — Next.js não mescla esses campos com o
    // title/description simples definidos acima, então sem repetir tudo
    // aqui o card compartilhado (WhatsApp, etc.) mostraria sempre
    // "TenhaVoz" em vez do título da campanha específica.
    openGraph: {
      title: campaign.title,
      description,
      siteName: "TenhaVoz",
      locale: "pt_BR",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: campaign.title,
      description,
    },
  };
}

export default async function PublicCampaignPage({ params }: PageProps) {
  const { slug } = await params;
  const supabase = createPublicClient();
  const campaign = await getPublishedCampaignBySlug(supabase, slug);

  if (!campaign) {
    notFound();
  }

  const admin = createAdminClient();

  // Versão antiga de uma campanha renovada: leva para a versão mais nova.
  // Se a consulta falhar, segue mostrando esta (nunca derruba a página).
  const newest = await getNewestVersion(admin, campaign.id).catch((err) => {
    console.error("[campanha] falha ao procurar versão mais nova", { slug, err });
    return null;
  });
  if (newest?.slug && newest.slug !== slug) {
    redirect(`/${newest.slug}`);
  }

  // Mesmo número do cartão no painel de quem criou. Se falhar, o contador some.
  const clicks = await getLineageStats(admin, [campaign.id])
    .then((stats) => stats[campaign.id]?.clicks ?? 0)
    .catch((err) => {
      console.error("[campanha] falha ao contar os cliques", { slug, err });
      return null;
    });

  // Rede de segurança para campanhas já salvas: um único endereço inválido
  // (ex.: ".gov.b") faria o app de e-mail recusar a mensagem para TODOS. Os
  // inválidos ficam de fora do link e o problema vai para o log.
  const validRecipients = campaign.recipients.filter(isValidEmailAddress);
  if (validRecipients.length !== campaign.recipients.length) {
    console.error("[campanha] destinatário(s) inválido(s) ignorado(s) no link", {
      slug,
      invalid: findInvalidEmails(campaign.recipients),
    });
  }

  // Defesa em profundidade: campanhas salvas antes da validação server-side
  // do link do Drive podem ter um esquema não-http(s) (ex.: javascript:).
  // Nunca vira href na página pública.
  const driveLink = parseDriveLink(campaign.drive_link ?? "");

  if (isCampaignExpired(campaign)) {
    return (
      <ExpiredCampaign
        title={campaign.title}
        slug={slug}
        clicks={clicks}
        subject={campaign.subject}
        recipients={validRecipients}
        manifestText={campaign.manifest_text}
        driveLink={driveLink.ok ? driveLink.value : null}
        sendMode={campaign.send_mode}
      />
    );
  }

  const { url: mailtoUrl } = buildMailtoUrl({
    recipients: validRecipients,
    sendMode: campaign.send_mode,
    subject: campaign.subject,
    body: withDriveLink(campaign.manifest_text, driveLink.ok ? driveLink.value : null),
  });

  const Template = getTemplateComponent(campaign.template_id);

  const safeCampaign = {
    ...campaign,
    recipients: validRecipients,
    drive_link: driveLink.ok ? driveLink.value : null,
  };

  // Comentários são um extra: se falharem, a página e o botão de envio seguem normais.
  let comments: PublicComment[] = [];
  try {
    comments = await listComments(admin, campaign.id);
  } catch (err) {
    console.error("[campanha] falha ao carregar os comentários", { slug, err });
  }

  const ad = await getAdToShow(supabase);

  return (
    <>
      <ViewTracker campaignId={campaign.id} />
      <Template campaign={safeCampaign} mailtoUrl={mailtoUrl} />
      {clicks !== null && <CampaignClickCounter clicks={clicks} />}
      <CampaignShareInvite url={`${SITE_URL}/${slug}`} title={campaign.title} />
      <div className="bg-paper px-4 py-6">
        <div className="mx-auto max-w-3xl">
          <AdSlot ad={ad} />
        </div>
      </div>
      <CommentsSection
        campaignId={campaign.id}
        campaignTitle={campaign.title}
        slug={slug}
        comments={comments}
        templateId={campaign.template_id}
        themeColor={campaign.theme_color}
      />
      <CreateYourOwnLink refSlug={campaign.slug} />
    </>
  );
}
