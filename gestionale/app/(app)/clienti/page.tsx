import type { Metadata } from "next";
import { ModuloInArrivo } from "@/components/modulo-in-arrivo";

export const metadata: Metadata = { title: "Clienti" };

export default function Page() {
  return <ModuloInArrivo titolo="Clienti" />;
}
