import Link from "next/link";
import CopyFallbackButtons from "@/components/CopyFallbackButtons";
import { formatClicks } from "@/components/CampaignClickCounter";
import type { SendMode } from "@/lib/types";

/**
 * Link de campanha encerrada sem versão nova no ar: mostra o resultado final,
 * deixa os campos para quem ainda quiser enviar por conta própria e convida
 * a criar a sua.
 */
export default function ExpiredCampaign({
  title,
  slug,
  clicks,
  subject,
  recipients,
  manifestText,
  driveLink,
  sendMode,
}: {
  title: string;
  slug: string;
  clicks: number | null;
  subject: string;
  recipients: string[];
  manifestText: string;
  driveLink: string | null;
  sendMode: SendMode;
}) {
  return (
    <main className="min-h-screen bg-paper px-4 py-10">
      <div className="mx-auto flex max-w-2xl flex-col gap-6">
        <header className="text-center">
          <p className="text-xs font-extrabold uppercase tracking-wide text-ink-soft">Campanha encerrada</p>
          <h1 className="display mt-2 text-3xl sm:text-4xl">{title}</h1>
          {clicks !== null && clicks > 0 && (
            <p className="mt-3 text-lg">
              Encerrada com <strong>{formatClicks(clicks)}</strong>.
            </p>
          )}
        </header>

        <CopyFallbackButtons
          heading="Ainda quer enviar? Copie e mande do seu e-mail"
          subject={subject}
          recipients={recipients}
          manifestText={manifestText}
          driveLink={driveLink}
          sendMode={sendMode}
          className="rounded-md border-2 border-ink bg-white p-4"
        />

        <div className="rounded-md border-2 border-ink bg-white p-5 text-center">
          <h2 className="display text-2xl">Tem uma causa? Crie a sua.</h2>
          <p className="mt-1 text-sm text-ink-soft">Monte uma campanha como esta e mobilize pessoas por e-mail.</p>
          <Link
            href={`/signup?origem=campanha&ref=${encodeURIComponent(slug)}`}
            className="mt-4 inline-block rounded-md bg-ink px-5 py-3 font-bold text-white hover:bg-brand-600"
          >
            Crie a sua no TenhaVoz
          </Link>
        </div>
      </div>
    </main>
  );
}
