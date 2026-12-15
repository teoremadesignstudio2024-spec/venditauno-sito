import type { NextRequest } from "next/server";
import { aggiornaSessione } from "@/lib/supabase/proxy";

// Controllo "ottimistico": il vero controllo dei permessi lo fa la RLS nel database.
export function proxy(request: NextRequest) {
  return aggiornaSessione(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};
