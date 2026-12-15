import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Logo } from "@/components/logo";
import { Planimetria } from "@/components/planimetria";
import { UtenteMobile } from "@/components/layout/app-shell";
import { ICONE } from "@/components/layout/icone";
import { dataLunga, saluto } from "@/lib/data-ora";
import { ETICHETTA_RUOLO, menuPerRuolo, type Ruolo } from "@/lib/permessi";

const DESCRIZIONI: Record<string, string> = {
  "/immobili": "Schede, foto e scadenze degli incarichi",
  "/pratiche": "La checklist di ogni vendita fino al rogito",
  "/clienti": "Anagrafiche e verifiche antiriciclaggio",
  "/provvigioni": "Quanto hai maturato e cosa è stato pagato",
  "/agenti": "La rete: piani, team e territori",
  "/impostazioni": "Piani e regole di calcolo delle provvigioni",
};

type Props = {
  utente: { nome: string; cognome: string; ruolo: Ruolo };
  esci: () => Promise<void>;
};

export function HomeBenvenuto({ utente, esci }: Props) {
  const sezioni = menuPerRuolo(utente.ruolo).filter((v) => v.href !== "/");

  return (
    <>
      {/* Intestazione blu notte: l'unico punto con la planimetria */}
      <section className="relative overflow-hidden bg-notte px-5 pb-14 pt-5 text-white md:rounded-3xl md:px-10 md:pb-12 md:pt-10">
        <Planimetria
          etichette={false}
          className="pointer-events-none absolute -bottom-10 -right-24 w-[300px] text-primary/25 md:-right-6 md:bottom-auto md:top-1/2 md:w-[480px] md:-translate-y-1/2 md:text-primary/35"
        />
        <div className="relative flex items-center justify-between md:hidden">
          <Logo chiaro className="text-[15px]" />
          <UtenteMobile nome={utente.nome} cognome={utente.cognome} esci={esci} />
        </div>
        <div className="relative mt-10 md:mt-0">
          <p className="text-sm font-medium text-notte-foreground">{dataLunga()}</p>
          <h1 className="mt-1.5 text-[34px] font-extrabold leading-[1.05] md:text-5xl">
            {saluto()},
            <br />
            {utente.nome}
          </h1>
          <p className="mt-3 inline-flex rounded-lg bg-white/10 px-2.5 py-1 text-xs font-semibold text-white/90">
            {ETICHETTA_RUOLO[utente.ruolo]}
          </p>
        </div>
      </section>

      {/* Lista delle sezioni, sopra il bordo dell'intestazione */}
      <section className="relative -mt-6 rounded-t-[28px] bg-background px-4 pt-6 md:mt-8 md:rounded-none md:px-0 md:pt-0">
        <h2 className="mb-3 px-1 text-[15px] font-bold">Le tue sezioni</h2>
        <ul className="overflow-hidden rounded-2xl bg-card shadow-[0_1px_2px_rgb(10_22_56/0.06)] md:grid md:grid-cols-2 md:gap-px md:bg-border">
          {sezioni.map((s) => {
            const Icona = ICONE[s.icona];
            return (
              <li key={s.href} className="border-b border-border last:border-b-0 md:border-b-0 md:bg-card">
                <Link href={s.href} className="flex items-center gap-4 px-4 py-4 transition-colors hover:bg-muted/50 md:px-5 md:py-5">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
                    <Icona className="size-[21px]" strokeWidth={1.9} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-bold">{s.etichetta}</span>
                    <span className="block text-[13px] leading-snug text-muted-foreground">{DESCRIZIONI[s.href]}</span>
                  </span>
                  <span className="hidden text-xs font-semibold text-muted-foreground sm:inline">In arrivo</span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" />
                </Link>
              </li>
            );
          })}
        </ul>
        <p className="mt-4 px-1 text-[13px] leading-relaxed text-muted-foreground">
          Questa è la bozza: le sezioni si attivano una alla volta. Qui arriverà il riepilogo di immobili, pratiche aperte e provvigioni.
        </p>
      </section>
    </>
  );
}
