import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Package ID PROVISÓRIO para QA. Fixar com a empresa antes da primeira
 * publicação no Google Play (depois não se troca applicationId do mesmo app).
 *
 * Os assets são locais: NÃO definir server.url na distribuição.
 * Atenção: a migração de /api e da autenticação para o contexto nativo
 * ainda é um bloqueio explícito; consulte docs/ANDROID-CAPACITOR.md.
 */
const config: CapacitorConfig = {
  appId: "br.com.sraluck.app",
  appName: "Sra. Luck",
  webDir: "../dist/client",
  loggingBehavior: "debug",
  backgroundColor: "#FBF7F5",
  server: {
    androidScheme: "https",
    cleartext: false,
  },
};

export default config;
