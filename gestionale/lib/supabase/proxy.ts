import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "./env";

const PERCORSI_PUBBLICI = ["/login"];

/** Rinnova la sessione Supabase a ogni richiesta e manda al login chi non è autenticato. */
export async function aggiornaSessione(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, anonKey } = supabaseEnv();

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });

  // getClaims verifica il token: non fidarsi di getSession lato server.
  const { data } = await supabase.auth.getClaims();
  const autenticato = Boolean(data?.claims?.sub);
  const pubblico = PERCORSI_PUBBLICI.some((p) => request.nextUrl.pathname.startsWith(p));

  if (!autenticato && !pubblico) {
    const dest = request.nextUrl.clone();
    dest.pathname = "/login";
    dest.search = "";
    return NextResponse.redirect(dest);
  }
  if (autenticato && request.nextUrl.pathname === "/login") {
    const dest = request.nextUrl.clone();
    dest.pathname = "/";
    return NextResponse.redirect(dest);
  }
  return response;
}
