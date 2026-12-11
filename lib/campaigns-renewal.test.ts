import { describe, expect, it, vi } from "vitest";
import { duplicateCampaign, publishCampaignAfterConfirmedPayment } from "./campaigns";
import type { Campaign } from "./types";

const source = {
  id: "old", user_id: "u1", title: "Cumpra a lei", subtitle: null, manifest_text: "Texto", subject: "Assunto",
  recipients: ["a@x.gov.br"], send_mode: "bcc", drive_link: null, template_id: 1, theme_color: null,
  slug: "cumpra-a-lei", status: "published", duration_hours: 168, expires_at: "2026-01-01T00:00:00Z",
  expiry_notified_at: null, created_at: "2025-12-25T00:00:00Z",
} as Campaign;

/** Client falso: guarda o que foi inserido e devolve as linhas dadas. */
function fakeClient(rows: Record<string, Partial<Campaign>>) {
  const inserts: Record<string, unknown>[] = [];
  const updates: Record<string, unknown>[] = [];
  const rpc = vi.fn(async () => ({ data: null, error: null }));
  const from = () => {
    let id = "";
    const q = {
      insert(row: Record<string, unknown>) { inserts.push(row); id = "new"; return q; },
      update(row: Record<string, unknown>) { updates.push(row); return q; },
      select() { return q; },
      eq(_col: string, value: string) { if (!id) id = value; return q; },
      async single() { return { data: { ...rows[id], id }, error: null }; },
    };
    return q;
  };
  return { client: { from, rpc } as never, inserts, updates, rpc };
}

describe("renovar campanha", () => {
  it("renovar guarda de qual campanha veio; duplicar não", async () => {
    const renew = fakeClient({ new: { slug: "cumpra-a-lei-abc123" } });
    await duplicateCampaign(renew.client, "u1", source, { renew: true });
    expect(renew.inserts[0]).toMatchObject({ renews_campaign_id: "old" });

    const dup = fakeClient({ new: { slug: "cumpra-a-lei-abc123" } });
    await duplicateCampaign(dup.client, "u1", source);
    expect(dup.inserts[0]).not.toHaveProperty("renews_campaign_id");
  });

  it("pagamento da renovação publica pela troca de link no banco, numa transação", async () => {
    const { client, rpc, updates } = fakeClient({
      new: { status: "draft", slug: "cumpra-a-lei-abc123", renews_campaign_id: "old", duration_hours: 72, title: "x" },
    });
    const result = await publishCampaignAfterConfirmedPayment(client, "new");
    expect(rpc).toHaveBeenCalledWith("publish_campaign_renewal", expect.objectContaining({ p_new: "new" }));
    expect(updates).toHaveLength(0);
    expect(result.alreadyPublished).toBe(false);
  });

  it("campanha comum continua publicando como antes, sem a troca", async () => {
    const { client, rpc, updates } = fakeClient({
      new: { status: "draft", slug: "nova", renews_campaign_id: null, duration_hours: 72, title: "x" },
    });
    await publishCampaignAfterConfirmedPayment(client, "new");
    expect(rpc).not.toHaveBeenCalled();
    expect(updates[0]).toMatchObject({ status: "published", slug: "nova" });
  });

  it("já publicada: não troca nada (webhook repetido)", async () => {
    const { client, rpc, updates } = fakeClient({
      new: { status: "published", slug: "cumpra-a-lei", renews_campaign_id: "old" },
    });
    const result = await publishCampaignAfterConfirmedPayment(client, "new");
    expect(result.alreadyPublished).toBe(true);
    expect(rpc).not.toHaveBeenCalled();
    expect(updates).toHaveLength(0);
  });
});
