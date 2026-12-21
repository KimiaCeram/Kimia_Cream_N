import { defineConfig } from "vite";

export default defineConfig({
  publicDir: false,
  build: { ssr: "functions/kimia-api/main.ts", outDir: "functions/kimia-api/dist", target: "node22", rolldownOptions: { output: { entryFileNames: "main.js" } } },
});
