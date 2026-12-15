import type { Metadata } from "next";
import { ModuloInArrivo } from "@/components/modulo-in-arrivo";

export const metadata: Metadata = { title: "Provvigioni" };

export default function Page() {
  return <ModuloInArrivo titolo="Provvigioni" />;
}
