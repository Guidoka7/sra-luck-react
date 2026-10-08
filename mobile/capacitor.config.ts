import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Sra. Luck — projeto Capacitor multiplataforma (Android + iOS).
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
const QA_PRODUCTION_ORIGIN = "https://sra-luck-react-tan.vercel.app";
const androidQaWebUrl = process.env.SRA_LUCK_ANDROID_QA_WEB_URL?.trim();
const iosQaWebUrl = process.env.SRA_LUCK_IOS_QA_WEB_URL?.trim();
if (androidQaWebUrl && iosQaWebUrl) {
  throw new Error("Defina apenas uma origem de QA por build: Android OU iOS.");
}
const qaWebUrl = androidQaWebUrl ?? iosQaWebUrl;

if (qaWebUrl) {
  let parsed: URL;
  try {
    parsed = new URL(qaWebUrl);
  } catch {
    throw new Error("A URL de QA mobile deve ser uma URL HTTPS válida.");
  }
  if (
    parsed.origin !== QA_PRODUCTION_ORIGIN ||
    parsed.pathname !== "/login" ||
    parsed.search !== "" ||
    parsed.hash !== "" ||
    Boolean(parsed.username) ||
    Boolean(parsed.password)
  ) {
    throw new Error("QA mobile permite apenas a URL HTTPS oficial /login.");
  }
}

if (qaWebUrl && (process.env.SRA_LUCK_ANDROID_RELEASE === "true" || process.env.SRA_LUCK_IOS_RELEASE === "true")) {
  throw new Error("Releases Android/iOS NÃO podem usar server.url; login nativo precisa ser homologado.");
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
