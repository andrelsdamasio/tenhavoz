import type { MetadataRoute } from "next";
import { createPublicClient } from "@/lib/supabase/public";
import { createAdminClient } from "@/lib/supabase/admin";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://tenhavoz.com.br";

export const revalidate = 3600;

/**
 * Páginas públicas + campanhas de e-mail no ar + vaquinhas ativas. Se o banco
 * falhar, o sitemap sai só com as páginas fixas (nunca quebra).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const fixed: MetadataRoute.Sitemap = ["", "/seguranca", "/anuncie", "/termos", "/privacidade"].map((path) => ({
    url: `${SITE_URL}${path}`,
    changeFrequency: "weekly",
    priority: path === "" ? 1 : 0.5,
  }));

  const now = Date.now();
  const dynamic: MetadataRoute.Sitemap = [];

  try {
    const { data } = await createPublicClient()
      .from("campaigns")
      .select("slug, expires_at")
      .eq("status", "published")
      .limit(5000);
    for (const c of data ?? []) {
      if (!c.slug) continue;
      if (c.expires_at && new Date(c.expires_at).getTime() < now) continue;
      dynamic.push({ url: `${SITE_URL}/${c.slug}`, changeFrequency: "daily", priority: 0.8 });
    }
  } catch (err) {
    console.error("[sitemap] falha ao listar campanhas", err);
  }

  try {
    const { data } = await createAdminClient()
      .from("fundraisers")
      .select("slug, ends_at, updated_at")
      .eq("status", "active")
      .limit(5000);
    for (const f of data ?? []) {
      if (f.ends_at && new Date(f.ends_at).getTime() < now) continue;
      dynamic.push({
        url: `${SITE_URL}/d/${f.slug}`,
        lastModified: f.updated_at,
        changeFrequency: "daily",
        priority: 0.8,
      });
    }
  } catch (err) {
    console.error("[sitemap] falha ao listar vaquinhas", err);
  }

  return [...fixed, ...dynamic];
}
