/**
 * Gate fail-closed para App Store, TestFlight e assinatura iOS.
 * Não aprova produção baseado em build do simulador ou QA remoto.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const path = resolve(import.meta.dirname, "../ios-release-readiness.json");
const checks = [
  "bundleIdOwnedAndConfirmed",
  "appleDeveloperTeamConfigured",
  "nativeAuthAndSameOriginApi",
  "iosPrivacyAndAccountDeletion",
  "fcmApnsConfigured",
  "pushPermissionAndLogoutValidated",
  "financialAndScheduleQa",
  "testedOnPhysicalIphone",
  "appStoreMetadataPrivacy",
  "signingAndProvisioning",
];
if (process.env.SRA_LUCK_IOS_QA_WEB_URL) {
  console.error("IOS RELEASE BLOQUEADO: server.url remoto de QA não pode ir para App Store.");
  process.exit(1);
}
if (!existsSync(path)) {
  console.error("IOS RELEASE BLOQUEADO: mobile/ios-release-readiness.json ausente; consultar docs/IOS-CAPACITOR.md.");
  process.exit(1);
}
const verdict = JSON.parse(readFileSync(path, "utf8"));
const missing = checks.filter((check) => verdict[check] !== true);
if (missing.length) {
  console.error("IOS RELEASE BLOQUEADO: homologação pendente:", missing.join(", "));
  process.exit(1);
}
console.log("Checklist documental iOS aprovado; ainda exige assinatura e validação Apple.");
