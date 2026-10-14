/**
 * Um aviso, três canais: Web Push (PWA), FCM Android e FCM iPhone.
 * O aviso é criado UMA vez no banco. A entrega é contabilizada nos logs
 * atuais somando dispositivos distintos de cada canal.
 */
import { enviarWebPushParaCliente, type WebPushPayload, type WebPushResultado } from "./web-push-sender";
import { enviarFCMParaCliente, enviarFCMParaIOS } from "./android-fcm-sender";
import { createServiceSupabaseClient, type Env } from "./supabase";

type Db = ReturnType<typeof createServiceSupabaseClient>;

export async function enviarPushParaClienteTodosCanais(
  env: Env,
  db: Db,
  clienteId: string,
  payload: WebPushPayload,
): Promise<WebPushResultado> {
  const results = await Promise.allSettled([
    enviarWebPushParaCliente(env, db, clienteId, payload),
    enviarFCMParaCliente(env, db, clienteId, payload),
    enviarFCMParaIOS(env, db, clienteId, payload),
  ]);

  const final: WebPushResultado = {
    configurado: false, assinaturas: 0, enviadas: 0, falhas: 0, removidas: 0, erros: [],
  };
  for (const item of results) {
    if (item.status !== "fulfilled") {
      final.falhas++;
      final.erros.push("Falha ao processar um dos canais push.");
      continue;
    }
    const r = item.value;
    final.configurado ||= r.configurado;
    final.assinaturas += r.assinaturas;
    final.enviadas += r.enviadas;
    final.falhas += r.falhas;
    final.removidas += r.removidas;
    // VAPID ausente não deve poluir logs quando o canal Android estiver ativo.
    final.erros.push(...r.erros);
  }
  if (results[0].status === "fulfilled" && !results[0].value.configurado &&
      (results[1].status === "fulfilled" && results[1].value.configurado ||
       results[2].status === "fulfilled" && results[2].value.configurado)) {
    final.erros = final.erros.filter((x) => x !== "VAPID não configurado.");
  }
  return final;
}
