import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const webDir = resolve(import.meta.dirname, "../../../dist/client");
const required = ["index.html", "simulador-iphone.webmanifest", "simulador-iphone-sw.js"];
const missing = required.filter((name) => !existsSync(resolve(webDir, name)));

if (missing.length) {
  console.error("Build React incompleto para Capacitor:", missing.join(", "));
  console.error("Execute 'npm ci && npm run build' na raiz antes de sincronizar o Android.");
  process.exit(1);
}

const html = readFileSync(resolve(webDir, "index.html"), "utf8");
if (!html.includes('id="root"') || !html.includes("/assets/")) {
  console.error("index.html não parece ser o build Vite da aplicação Sra. Luck.");
  process.exit(1);
}
const assetsPath = resolve(webDir, "assets");
if (!existsSync(assetsPath) || readdirSync(assetsPath).length === 0) {
  console.error("Build sem assets JavaScript/CSS gerados pelo Vite.");
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(resolve(webDir, "simulador-iphone.webmanifest"), "utf8"));
if (manifest.start_url !== "/agenda") {
  console.error("Entrada PWA inesperada; revisar rotas web antes de empacotar.");
  process.exit(1);
}

console.log("Bundle React validado em", webDir);
console.log("IMPORTANTE: build Android NÃO implica login/API/push nativo homologados.");
