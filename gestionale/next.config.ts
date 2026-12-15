import type { NextConfig } from "next";

// cacheComponents spento di proposito: ogni pagina dipende dall'utente e dai suoi permessi (RLS),
// quindi niente cache lato server dei dati. Vedi CLAUDE.md.
const nextConfig: NextConfig = {
  // Il gestionale è pubblicato su venditauno.it/gestionale: il worker del sito
  // inoltra /gestionale/* al deploy di Vercel (vedi ../gestionale-proxy.js).
  basePath: "/gestionale",
  experimental: {
    serverActions: {
      // Le richieste arrivano da venditauno.it attraverso il worker, non dal dominio di Vercel.
      allowedOrigins: ["venditauno.it", "www.venditauno.it"],
    },
  },
  // L’indicatore di sviluppo coprirebbe la barra di navigazione del telefono.
  devIndicators: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
