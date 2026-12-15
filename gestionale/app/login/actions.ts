"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { creaClientServer } from "@/lib/supabase/server";

export type StatoLogin = { errore?: string };

const schema = z.object({
  email: z.email(),
  password: z.string().min(1),
});

export async function accedi(_prev: StatoLogin, formData: FormData): Promise<StatoLogin> {
  const dati = schema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!dati.success) return { errore: "Inserisci email e password." };

  const supabase = await creaClientServer();
  const { error } = await supabase.auth.signInWithPassword(dati.data);
  // Messaggio generico: non diciamo se l'email esiste. Niente dati personali nei log.
  if (error) return { errore: "Email o password non corretti." };

  redirect("/");
}

export async function esci() {
  const supabase = await creaClientServer();
  await supabase.auth.signOut();
  redirect("/login");
}
