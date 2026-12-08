import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Sra. Luck Android — projeto Capacitor.
 *
 * O bundle LOCAL continua sendo o padrão (e a única arquitetura aprovada para
 * releases futuros). Para homologação de login, o CI pode emitir um APK DEBUG
 * temporário que abre a origem HTTPS da própria API. Assim, os cookies
 * HttpOnly/SameSite=Lax e /api permanecem same-origin — sem desabilitar CSRF
 * nem colocar credenciais no APK.
 *
 * server.url NÃO é apropriado para publicação na Google Play. O release está
 * bloqueado até a autenticação nativa de assets locais ser homologada.
 */
const QA_PRODUCTION_ORIGIN = "https://sra-luck-react-ruby.vercel.app";
const qaWebUrl = process.env.SRA_LUCK_ANDROID_QA_WEB_URL?.trim();

if (qaWebUrl) {
  let parsed: URL;
  try {
    parsed = new URL(qaWebUrl);
  } catch {
    throw new Error("SRA_LUCK_ANDROID_QA_WEB_URL deve ser uma URL HTTPS válida.");
  }
  if (
    parsed.origin !== QA_PRODUCTION_ORIGIN ||
    parsed.pathname !== "/login" ||
    parsed.search !== "" ||
    parsed.hash !== "" ||
    Boolean(parsed.username) ||
    Boolean(parsed.password)
  ) {
    throw new Error("QA Android permite apenas a URL HTTPS oficial /login.");
  }
}

if (qaWebUrl && process.env.SRA_LUCK_ANDROID_RELEASE === "true") {
  throw new Error("AAB de release NÃO pode usar server.url; login nativo ainda precisa ser homologado.");
}

const config: CapacitorConfig = {
  appId: "br.com.sraluck.app",
  appName: "Sra. Luck",
  webDir: "../dist/client",
  loggingBehavior: "debug",
  backgroundColor: "#FBF7F5",
  server: {
    androidScheme: "https",
    cleartext: false,
    ...(qaWebUrl ? { url: qaWebUrl } : {}),
  },
};

export default config;
