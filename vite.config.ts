import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const configRoot = fileURLToPath(new URL(".", import.meta.url));
const { assertPublicEnv } = createRequire(import.meta.url)("./scripts/public-env-guard.cjs");

export default defineConfig(({ mode }) => {
  assertPublicEnv(loadEnv(mode, process.cwd(), "VITE_"));
  return {
  plugins: [react(), cloudflare()],
  server: {
    port: 5173,
    strictPort: true,
    hmr: true,
  },
  resolve: {
    alias: {
      "@": path.resolve(configRoot, "src"),
      "next/navigation": path.resolve(configRoot, "src/shims/next-navigation.ts"),
      "next/link": path.resolve(configRoot, "src/shims/next-link.tsx"),
      "next/image": path.resolve(configRoot, "src/shims/next-image.tsx"),
    },
  },
  };
});
