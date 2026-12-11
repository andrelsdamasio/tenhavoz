import ShareButtons from "@/components/ShareButtons";

/**
 * Convite para espalhar a campanha, logo depois do botão de envio: o melhor
 * momento para pedir "chame mais gente" é quando a pessoa acabou de enviar.
 */
export default function CampaignShareInvite({ url, title }: { url: string; title: string }) {
  return (
    <section aria-labelledby="share-invite-title" className="bg-paper px-4 pt-6">
      <div className="mx-auto max-w-3xl rounded-md border-2 border-ink bg-white p-5">
        <h2 id="share-invite-title" className="display text-2xl">
          Já enviou? Agora chame mais gente.
        </h2>
        <p className="mt-1 text-sm text-ink-soft">
          Pressão é número. Mande o link para 3 pessoas que também se importam com esta causa.
        </p>
        <ShareButtons url={url} title={title} className="mt-3" />
      </div>
    </section>
  );
}
