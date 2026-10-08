import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const configFile = resolve("capacitor.config.ts");
const webIndex = resolve("dist/client/index.html");
const androidGradle = resolve("android/app/build.gradle");
for (const file of [configFile, webIndex, androidGradle]) {
  if (!existsSync(file)) throw new Error("Arquivo Android obrigatório ausente: " + file);
}
const androidConfig = readFileSync(androidGradle, "utf8");
if (!androidConfig.includes("applicationId")) throw new Error("O projeto Android está sem applicationId.");
console.log("Estrutura inicial Capacitor/Android encontrada.");
console.log("ATENÇÃO: isto NÃO valida login, cookies, push, assinatura ou testes em dispositivo.");
