import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Identificador PROVISÓRIO: confirmar a titularidade e o package id da empresa
 * antes de emitir o primeiro release na Play Store (não pode ser alterado
 * depois da publicação). O backend permanece no servidor HTTPS.
 *
 * Em desenvolvimento, CAPACITOR_WEB_URL permite abrir um preview HTTPS
 * com /api e cookies same-origin. NÃO usar server.url em builds de release.
 */
const remoteUrl = process.env.CAPACITOR_WEB_URL?.trim();
if (remoteUrl && !/^https:\/\/[^/]+(?:\/.*)?$/.test(remoteUrl)) {
  throw new Error("CAPACITOR_WEB_URL deve ser uma URL HTTPS.");
}
if (process.env.CAPACITOR_RELEASE === "true" && remoteUrl) {
  throw new Error("Build de release não pode depender de CAPACITOR_WEB_URL.");
}

const config: CapacitorConfig = {
  appId: "br.com.sraluck.clientes",
  appName: "Sra. Luck",
  webDir: "dist/client",
  bundledWebRuntime: false,
  android: {
    backgroundColor: "#FBF7F5",
    allowMixedContent: false,
  },
  ...(remoteUrl ? { server: { url: remoteUrl, cleartext: false } } : {}),
};

export default config;
