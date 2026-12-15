import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { creaClientServer } from "@/lib/supabase/server";
import type { Ruolo } from "@/lib/permessi";

export type UtenteCorrente = {
  id: string;
  ruolo: Ruolo;
  nome: string;
  cognome: string;
};

/**
 * Utente collegato, con il suo profilo. Manda al login se non c'è una sessione valida
 * o se il profilo è disattivato. Una sola lettura per richiesta (cache di React).
 */
export const utenteCorrente = cache(async (): Promise<UtenteCorrente> => {
  const supabase = await creaClientServer();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  if (!id) redirect("/login");

  const { data: profilo } = await supabase
    .from("profili")
    .select("id, ruolo, nome, cognome, attivo")
    .eq("id", id)
    .single();

  if (!profilo || !profilo.attivo) redirect("/login?errore=disattivato");
  return { id: profilo.id, ruolo: profilo.ruolo, nome: profilo.nome, cognome: profilo.cognome };
});
