import { AppShell } from "@/components/layout/app-shell";
import { utenteCorrente } from "@/lib/auth";
import { esci } from "@/app/login/actions";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const utente = await utenteCorrente();
  return (
    <AppShell utente={utente} esci={esci}>
      {children}
    </AppShell>
  );
}
