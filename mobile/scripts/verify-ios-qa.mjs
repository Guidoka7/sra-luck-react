/**
 * Verificações estáticas de pré-build para a base iOS Capacitor 8.
 * Não carrega perfis de provisionamento, tokens ou segredos.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const cfg = readFileSync(resolve(root, "capacitor.config.ts"), "utf8");
const ignored = readFileSync(resolve(root, ".gitignore"), "utf8");
assert.equal(pkg.dependencies["@capacitor/ios"], pkg.dependencies["@capacitor/core"]);
assert.equal(pkg.dependencies["@capacitor/android"], pkg.dependencies["@capacitor/core"]);
assert.match(cfg, /appId: "br\.com\.sraluck\.app"/);
assert.match(cfg, /SRA_LUCK_IOS_QA_WEB_URL/);
assert.match(cfg, /SRA_LUCK_IOS_RELEASE/);
assert.match(cfg, /parsed\.origin !== QA_PRODUCTION_ORIGIN/);
assert.match(ignored, /^GoogleService-Info\.plist$/m);
assert.match(ignored, /^\*\.p8$/m);
assert.ok(!existsSync(resolve(root, "native/ios/GoogleService-Info.plist")));
const url = process.env.SRA_LUCK_IOS_QA_WEB_URL;
if (url) {
  const origin = new URL(url);
  assert.equal(origin.href, "https://sra-luck-react-tan.vercel.app/login");
  assert.notEqual(process.env.SRA_LUCK_IOS_RELEASE, "true", "QA remoto jamais é release");
}
console.log("iOS QA: dependências e identidade consistentes; certificados e Firebase privados fora do repositório.");
