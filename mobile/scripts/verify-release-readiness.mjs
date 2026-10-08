/**
 * Falha fechada: o AAB só deve ser assinado após aprovação explícita
 * das integrações nativas. Não gravar credenciais/certificados aqui.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const path = resolve(import.meta.dirname, "../release-readiness.json");
const checks = [
  "backendSameOriginOrNativeAuth",
  "nativePushFcm",
  "authAndLogout",
  "financialFlows",
  "paymentReturn",
  "privacyAndDeletion",
  "android36",
  "deviceQa",
  "signingConfigured",
];
if (!existsSync(path)) {
  console.error("PUBLICAÇÃO BLOQUEADA: mobile/release-readiness.json ausente. Ver docs/ANDROID-CAPACITOR.md");
  process.exit(1);
}
const verdict = JSON.parse(readFileSync(path, "utf8"));
const missing = checks.filter((check) => verdict[check] !== true);
if (missing.length) {
  console.error("PUBLICAÇÃO BLOQUEADA: falta homologar:", missing.join(", "));
  process.exit(1);
}
console.log("Gate documental de publicação aprovado; ainda executar validações Play Console e release nativa.");
