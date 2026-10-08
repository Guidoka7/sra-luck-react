import { describe, expect, it } from "vitest";
import { fcmHabilitado, resultadoFCMVazio } from "./android-fcm-sender";
import type { Env } from "./supabase";

describe("Firebase Cloud Messaging", () => {
  it("não diz que o push Android está ativo sem credenciais do servidor", () => {
    expect(fcmHabilitado({} as Env)).toBe(false);
    expect(fcmHabilitado({ FCM_SERVICE_ACCOUNT_JSON: "{}" } as Env)).toBe(false);
    expect(fcmHabilitado({ FCM_SERVICE_ACCOUNT_JSON: "invalid" } as Env)).toBe(false);
  });

  it("recusa projetos/contas de serviço que possam causar SSRF", () => {
    expect(fcmHabilitado({ FCM_SERVICE_ACCOUNT_JSON: JSON.stringify({
      type: "service_account", project_id: "https://example.com", client_email: "test@example.com",
      private_key: "-----BEGIN PRIVATE KEY----- invalid",
    }) } as Env)).toBe(false);
  });

  it("só aceita a forma da conta de serviço e não expõe o segredo", () => {
    const fcm = { FCM_SERVICE_ACCOUNT_JSON: JSON.stringify({
      type: "service_account", project_id: "sra-luck-android",
      client_email: "firebase-adminsdk@sra-luck-android.iam.gserviceaccount.com",
      private_key: "-----BEGIN PRIVATE KEY-----\nFAKE_TEST_KEY\n-----END PRIVATE KEY-----",
    }) } as Env;
    expect(fcmHabilitado(fcm)).toBe(true);
    expect(resultadoFCMVazio(false)).toMatchObject({ configurado: false, enviadas: 0, assinaturas: 0 });
  });
});
