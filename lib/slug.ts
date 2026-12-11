const SLUG_MAX = 60;

/**
 * Normaliza um texto pro formato de slug (minúsculo, sem acento, hifens).
 * Passando de 60 letras, corta na última palavra inteira (nunca sai um
 * pedaço como "...querem-vot"). Só vale para links novos: os salvos não mudam.
 */
export function sanitizeSlug(input: string): string {
  const full = input
    .normalize("NFD")
    .replace(new RegExp("[\\u0300-\\u036f]", "g"), "") // remove acentos (marcas combinantes pos-NFD)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  if (full.length <= SLUG_MAX) return full;
  // Se a letra 61 é um hífen, a palavra 60 termina inteira; senão volta até o último hífen.
  const cut = full.slice(0, SLUG_MAX + 1);
  const lastHyphen = cut.lastIndexOf("-");
  // Uma palavra só, maior que o limite: não há onde cortar, corta seco.
  return lastHyphen > 0 ? cut.slice(0, lastHyphen) : full.slice(0, SLUG_MAX);
}

/**
 * Segmentos de primeiro nível já usados por rotas do próprio app — um slug
 * de campanha igual a um desses "sequestraria" a rota (ex.: campanha
 * "admin" respondendo em /admin em vez do painel). Checado antes de usar o
 * slug desejado pelo usuário; ver createDraftCampaign em lib/campaigns.ts.
 */
const RESERVED_SLUGS = new Set([
  "login",
  "signup",
  "admin",
  "api",
  "auth",
  "dashboard",
  "p",
  "d",
  "doar",
  "privacidade",
  "termos",
  "favicon.ico",
  "robots.txt",
  "sitemap.xml",
]);

export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.has(slug);
}

/** Gera um slug único e amigável para a URL pública da campanha (/[slug]). */
export function generateSlug(title: string): string {
  const base = sanitizeSlug(title);
  const suffix = crypto.randomUUID().slice(0, 6);
  return base ? `${base}-${suffix}` : suffix;
}
