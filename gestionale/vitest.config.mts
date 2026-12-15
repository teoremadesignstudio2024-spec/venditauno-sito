import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname) } },
  test: {
    include: ["lib/**/*.test.ts", "supabase/tests/**/*.test.ts"],
    // I test del database creano ognuno il proprio database: niente conflitti, ma niente parallelismo selvaggio.
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 60000,
  },
});
