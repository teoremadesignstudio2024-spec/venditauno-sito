import type { NextConfig } from "next";

// cacheComponents spento di proposito: ogni pagina dipende dall'utente e dai suoi permessi (RLS),
// quindi niente cache lato server dei dati. Vedi CLAUDE.md.
const nextConfig: NextConfig = {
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
