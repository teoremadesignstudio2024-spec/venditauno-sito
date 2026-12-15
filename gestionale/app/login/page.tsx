import type { Metadata } from "next";
import { Logo } from "@/components/logo";
import { Planimetria } from "@/components/planimetria";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Accedi" };

const ERRORI: Record<string, string> = {
  disattivato: "Il tuo account non è attivo. Chiedi all'amministrazione di riattivarlo.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { errore } = await searchParams;
  const messaggio = typeof errore === "string" ? ERRORI[errore] : undefined;

  return (
    <main className="flex min-h-dvh flex-col bg-notte lg:grid lg:grid-cols-[1.1fr_1fr]">
      {/* Lato blu notte con la planimetria che si disegna */}
      <section className="relative flex flex-col overflow-hidden px-6 pb-12 pt-7 text-white lg:justify-between lg:p-14">
        <Logo chiaro className="text-lg" />
        <div className="mx-auto my-6 w-full max-w-[230px] text-primary lg:my-0 lg:max-w-[560px]">
          <Planimetria animata className="w-full [&_text]:fill-notte-foreground" />
        </div>
        <div className="max-w-md">
          <h2 className="text-[24px] font-extrabold leading-[1.12] lg:text-5xl">
            Ogni casa, ogni pratica, ogni provvigione.
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-notte-foreground lg:mt-3 lg:text-base">
            Il gestionale degli agenti della rete UNO.
          </p>
        </div>
      </section>

      {/* Modulo di accesso */}
      <section className="-mt-6 flex flex-1 flex-col rounded-t-[28px] bg-card px-6 pb-10 pt-8 lg:mt-0 lg:items-center lg:justify-center lg:rounded-none lg:px-14">
        <div className="w-full lg:max-w-sm">
          <h1 className="text-[26px] font-extrabold">Accedi</h1>
          <p className="mb-7 mt-1.5 text-sm text-muted-foreground">Con l&apos;email e la password ricevute dall&apos;amministrazione.</p>
          <LoginForm erroreIniziale={messaggio} />
        </div>
      </section>
    </main>
  );
}
