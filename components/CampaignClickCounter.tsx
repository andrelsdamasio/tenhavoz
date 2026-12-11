/**
 * Contador público da campanha de e-mail. Diz "cliques para enviar", não
 * "pessoas": a mesma pessoa pode clicar mais de uma vez. É o mesmo número do
 * cartão da campanha no painel de quem criou (soma as versões renovadas).
 */
export function formatClicks(clicks: number): string {
  return `${clicks.toLocaleString("pt-BR")} ${clicks === 1 ? "clique" : "cliques"} para enviar`;
}

export default function CampaignClickCounter({ clicks }: { clicks: number }) {
  // Com zero, o número desanima em vez de puxar: só aparece a partir do 1º clique.
  if (clicks <= 0) return null;
  return (
    <section aria-label="Cliques na campanha" className="bg-paper px-4 pt-6">
      <p className="mx-auto max-w-3xl text-center text-lg font-bold">
        <span className="display text-3xl">{clicks.toLocaleString("pt-BR")}</span>{" "}
        {clicks === 1 ? "clique" : "cliques"} para enviar
      </p>
    </section>
  );
}
