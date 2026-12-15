// Gestionale UNO su venditauno.it/gestionale.
// L'app (cartella gestionale/, Next.js) gira su Vercel; questo worker inoltra le richieste
// mantenendo l'indirizzo venditauno.it. L'indirizzo di Vercel sta nella variabile
// GESTIONALE_ORIGIN, impostata nel pannello Cloudflare (Worker > Settings > Variables),
// es. https://uno-gestionale.vercel.app. Finché manca, /gestionale mostra "in preparazione".

export const GESTIONALE_PATH = "/gestionale";

export function isGestionale(pathname) {
  return pathname === GESTIONALE_PATH || pathname.startsWith(`${GESTIONALE_PATH}/`);
}

function paginaInPreparazione() {
  const html = `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Gestionale UNO</title></head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0a1638;color:#fff;font-family:Montserrat,system-ui,sans-serif;text-align:center;padding:24px">
<div><p style="font-size:22px;font-weight:800;margin:0 0 8px">Gestionale in preparazione</p><p style="margin:0;color:#aab6d6">Sarà disponibile a breve.</p></div></body></html>`;
  return new Response(html, {
    status: 503,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}

export async function handleGestionale(request, env) {
  const origin = (env.GESTIONALE_ORIGIN || "").replace(/\/+$/, "");
  if (!origin) return paginaInPreparazione();

  const url = new URL(request.url);
  const target = new URL(url.pathname + url.search, origin);

  const headers = new Headers(request.headers);
  headers.set("X-Forwarded-Host", url.host);
  headers.set("X-Forwarded-Proto", url.protocol.replace(":", ""));

  const res = await fetch(target, {
    method: request.method,
    headers,
    body: ["GET", "HEAD"].includes(request.method) ? undefined : await request.arrayBuffer(),
    redirect: "manual",
  });

  const out = new Response(res.body, res);
  // I redirect di Vercel puntano al suo dominio: li riportiamo su venditauno.it.
  const location = out.headers.get("Location");
  if (location) {
    const loc = new URL(location, origin);
    if (loc.origin === new URL(origin).origin) {
      out.headers.set("Location", `${url.origin}${loc.pathname}${loc.search}${loc.hash}`);
    }
  }
  // Area riservata: mai nei motori di ricerca, mai in cache condivise.
  out.headers.set("X-Robots-Tag", "noindex, nofollow");
  // Vercel decide già la cache (file statici sì, pagine no); se manca, niente cache.
  if (!out.headers.has("Cache-Control")) out.headers.set("Cache-Control", "private, no-store");
  return out;
}
