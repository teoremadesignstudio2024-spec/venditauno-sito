import { LogOut } from "lucide-react";
import { Logo } from "@/components/logo";
import { MenuInBasso, MenuLaterale } from "./navigazione";
import { ETICHETTA_RUOLO, menuPerRuolo, type Ruolo } from "@/lib/permessi";

type Props = {
  utente: { nome: string; cognome: string; ruolo: Ruolo };
  esci: () => Promise<void>;
  children: React.ReactNode;
};

function iniziali(nome: string, cognome: string) {
  return `${nome.charAt(0)}${cognome.charAt(0)}`.toUpperCase() || "?";
}

export function AppShell({ utente, esci, children }: Props) {
  const voci = menuPerRuolo(utente.ruolo);
  // Sul telefono: le 5 voci principali in basso, le altre si raggiungono dalla Home.
  const vociTelefono = voci.slice(0, 5);

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col bg-notte px-4 pb-4 pt-6 md:flex">
        <div className="px-3 pb-9">
          <Logo chiaro className="text-[15px]" />
        </div>
        <MenuLaterale voci={voci} />
        <div className="mt-auto flex items-center gap-3 rounded-xl bg-white/[0.05] p-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-notte-2 text-[13px] font-bold text-white">
            {iniziali(utente.nome, utente.cognome)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-white">
              {utente.nome} {utente.cognome}
            </p>
            <p className="truncate text-xs text-notte-foreground">{ETICHETTA_RUOLO[utente.ruolo]}</p>
          </div>
          <form action={esci}>
            <button type="submit" aria-label="Esci" className="rounded-lg p-2 text-notte-foreground hover:bg-white/10 hover:text-white">
              <LogOut className="size-4" />
            </button>
          </form>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <main className="mx-auto w-full max-w-6xl flex-1 pb-28 md:px-10 md:pb-12 md:pt-8">{children}</main>
      </div>

      <MenuInBasso voci={vociTelefono} />
    </div>
  );
}

/** Iniziali e pulsante Esci per le intestazioni su telefono. */
export function UtenteMobile({ nome, cognome, esci }: { nome: string; cognome: string; esci: () => Promise<void> }) {
  return (
    <form action={esci} className="flex items-center gap-1 md:hidden">
      <span className="flex size-9 items-center justify-center rounded-xl bg-white/10 text-[13px] font-bold text-white">
        {iniziali(nome, cognome)}
      </span>
      <button type="submit" aria-label="Esci" className="rounded-lg p-2 text-notte-foreground">
        <LogOut className="size-[18px]" />
      </button>
    </form>
  );
}
