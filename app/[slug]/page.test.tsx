import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getPublished = vi.fn();
const getNewest = vi.fn();
const getLineage = vi.fn();
let expired = false;
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (to: string) => { throw new Error(`REDIRECT:${to}`); },
}));
vi.mock("@/lib/supabase/public", () => ({ createPublicClient: () => ({}) }));
vi.mock("@/lib/campaigns", () => ({
  getPublishedCampaignBySlug: (...a: unknown[]) => getPublished(...a),
  getNewestVersion: (...a: unknown[]) => getNewest(...a),
  isCampaignExpired: () => expired,
}));
vi.mock("@/lib/events", () => ({ getLineageStats: (...a: unknown[]) => getLineage(...a) }));
vi.mock("@/components/ViewTracker", () => ({ default: () => null }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
const listComments = vi.fn();
vi.mock("@/lib/comments", () => ({ listComments: (...a: unknown[]) => listComments(...a) }));
vi.mock("@/components/CommentsSection", () => ({
  default: ({ comments }: { comments: { body: string }[] }) => `COMENTARIOS:${comments.map((c) => c.body).join("|")}`,
}));

import Page from "./page";

const base = {
  id: "c1", title: "Cumpra a lei", subtitle: null, manifest_text: "Texto", subject: "Assunto",
  send_mode: "bcc", drive_link: null, template_id: 1, theme_color: null, slug: "cumpra",
  status: "published", expires_at: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  expired = false;
  listComments.mockResolvedValue([]);
  getNewest.mockResolvedValue(null);
  getLineage.mockResolvedValue({});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("página pública: destinatários inválidos", () => {
  it("um endereço inválido salvo NÃO entra no link: o envio funciona para os demais", async () => {
    getPublished.mockResolvedValue({
      ...base,
      recipients: ["educacao.educacao@goiania.go.gov.b", "gabinete@goiania.go.gov.br"],
    });
    const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ slug: "cumpra" }) }));
    expect(html).toContain("mailto:?bcc=gabinete@goiania.go.gov.br&amp;");
    expect(html).not.toContain("gov.b,");
    expect(html).not.toContain("gov.b&");
    expect(html).not.toContain("goiania.go.gov.b<");
  });

  it("todos válidos: link com todos", async () => {
    getPublished.mockResolvedValue({ ...base, recipients: ["a@x.gov.br", "b@y.com"] });
    const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ slug: "cumpra" }) }));
    expect(html).toContain("bcc=a@x.gov.br,b@y.com");
  });
});

describe("página pública: comentários", () => {
  it("mostra os comentários da campanha", async () => {
    getPublished.mockResolvedValue({ ...base, recipients: ["a@x.gov.br"] });
    listComments.mockResolvedValue([{ id: "1", author_name: "Ana", body: "Apoio!", created_at: "2026-11-08T12:00:00Z" }]);
    const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ slug: "cumpra" }) }));
    expect(html).toContain("COMENTARIOS:Apoio!");
  });

  it("falha ao carregar comentários não derruba a página nem o botão de envio", async () => {
    getPublished.mockResolvedValue({ ...base, recipients: ["a@x.gov.br"] });
    listComments.mockRejectedValue(new Error("banco fora"));
    const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ slug: "cumpra" }) }));
    expect(html).toContain("mailto:?bcc=a@x.gov.br");
    expect(html).toContain("COMENTARIOS:");
  });
});

const render = async (slug = "cumpra") =>
  renderToStaticMarkup(await Page({ params: Promise.resolve({ slug }) }));

describe("página pública: contador de cliques", () => {
  it("mostra \"X cliques para enviar\" com o número somado das versões", async () => {
    getPublished.mockResolvedValue({ ...base, recipients: ["a@x.gov.br"] });
    getLineage.mockResolvedValue({ c1: { views: 1339, clicks: 1407 } });
    const html = await render();
    expect(html).toContain("1.407</span> cliques para enviar");
    expect(html).not.toMatch(/1\.407\D{0,20}pessoas/);
  });

  it("um clique: singular", async () => {
    getPublished.mockResolvedValue({ ...base, recipients: ["a@x.gov.br"] });
    getLineage.mockResolvedValue({ c1: { views: 3, clicks: 1 } });
    expect(await render()).toContain("1</span> clique para enviar");
  });

  it("zero cliques ou falha na contagem: sem contador, página normal", async () => {
    getPublished.mockResolvedValue({ ...base, recipients: ["a@x.gov.br"] });
    expect(await render()).not.toContain("para enviar");
    getLineage.mockRejectedValue(new Error("banco fora"));
    const html = await render();
    expect(html).not.toContain("para enviar");
    expect(html).toContain("mailto:?bcc=a@x.gov.br");
  });
});

describe("página pública: versões renovadas", () => {
  it("link de versão antiga leva para a versão mais nova", async () => {
    getPublished.mockResolvedValue({ ...base, recipients: ["a@x.gov.br"] });
    getNewest.mockResolvedValue({ id: "c3", slug: "cumpra-nova" });
    await expect(render()).rejects.toThrow("REDIRECT:/cumpra-nova");
  });

  it("já é a mais nova (mesmo link): não redireciona", async () => {
    getPublished.mockResolvedValue({ ...base, recipients: ["a@x.gov.br"] });
    getNewest.mockResolvedValue({ id: "c1", slug: "cumpra" });
    expect(await render()).toContain("mailto:?bcc=a@x.gov.br");
  });

  it("falha ao procurar versão nova não derruba a página", async () => {
    getPublished.mockResolvedValue({ ...base, recipients: ["a@x.gov.br"] });
    getNewest.mockRejectedValue(new Error("banco fora"));
    expect(await render()).toContain("mailto:?bcc=a@x.gov.br");
  });
});

describe("página pública: campanha encerrada sem versão nova", () => {
  it("mostra o resultado final, os campos para copiar e \"Crie a sua\"", async () => {
    expired = true;
    getPublished.mockResolvedValue({ ...base, recipients: ["a@x.gov.br"] });
    getLineage.mockResolvedValue({ c1: { views: 1339, clicks: 1407 } });
    const html = await render();
    expect(html).toContain("Campanha encerrada");
    expect(html).toContain("Encerrada com <strong>1.407 cliques para enviar</strong>");
    expect(html).toContain("a@x.gov.br");
    expect(html).toContain("Assunto");
    expect(html).toContain("Crie a sua no TenhaVoz");
    expect(html).not.toContain("mailto:");
  });
});
