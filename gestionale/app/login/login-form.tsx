"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { accedi, type StatoLogin } from "./actions";

export function LoginForm({ erroreIniziale }: { erroreIniziale?: string }) {
  const [stato, azione, inCorso] = useActionState<StatoLogin, FormData>(accedi, { errore: erroreIniziale });

  return (
    <form action={azione} className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required placeholder="nome@unorealestate.it" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="password">Password</Label>
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      {stato.errore && (
        <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive">
          {stato.errore}
        </p>
      )}
      <Button type="submit" size="lg" disabled={inCorso} className="mt-3 w-full">
        {inCorso ? "Accesso in corso…" : "Accedi"}
      </Button>
    </form>
  );
}
