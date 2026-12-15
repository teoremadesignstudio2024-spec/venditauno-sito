// Visibilità delle voci di menu per ruolo. Serve SOLO all'interfaccia:
// il controllo vero dei dati lo fa la RLS nel database.

export type Ruolo = "admin" | "manager" | "capo_squadra" | "agente" | "backoffice";

export const ETICHETTA_RUOLO: Record<Ruolo, string> = {
  admin: "Admin",
  manager: "Manager di territorio",
  capo_squadra: "Capo squadra",
  agente: "Agente",
  backoffice: "Back office",
};

export type VoceMenu = {
  href: string;
  etichetta: string;
  icona: "home" | "agenti" | "immobili" | "pratiche" | "clienti" | "provvigioni" | "impostazioni";
  ruoli: Ruolo[];
};

const TUTTI: Ruolo[] = ["admin", "manager", "capo_squadra", "agente", "backoffice"];

export const MENU: VoceMenu[] = [
  { href: "/", etichetta: "Home", icona: "home", ruoli: TUTTI },
  { href: "/immobili", etichetta: "Immobili", icona: "immobili", ruoli: TUTTI },
  { href: "/pratiche", etichetta: "Pratiche", icona: "pratiche", ruoli: TUTTI },
  { href: "/clienti", etichetta: "Clienti", icona: "clienti", ruoli: TUTTI },
  { href: "/provvigioni", etichetta: "Provvigioni", icona: "provvigioni", ruoli: ["admin", "manager", "capo_squadra", "agente"] },
  { href: "/agenti", etichetta: "Agenti", icona: "agenti", ruoli: ["admin", "manager", "capo_squadra", "backoffice"] },
  { href: "/impostazioni", etichetta: "Impostazioni", icona: "impostazioni", ruoli: ["admin"] },
];

export function menuPerRuolo(ruolo: Ruolo): VoceMenu[] {
  return MENU.filter((v) => v.ruoli.includes(ruolo));
}
