import { HomeBenvenuto } from "@/components/home-benvenuto";
import { utenteCorrente } from "@/lib/auth";
import { esci } from "@/app/login/actions";

export default async function HomePage() {
  const utente = await utenteCorrente();
  return <HomeBenvenuto utente={utente} esci={esci} />;
}
