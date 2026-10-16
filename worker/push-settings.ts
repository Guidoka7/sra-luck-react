/** Metadados dos canais do mesmo aviso. Nunca retorna token ou conta privada. */
import { obterCredencialParaValidacao, integracaoDesativada } from "./integrations-credenciais";
import { carregarContaFCM, fingerprintFCM } from "./android-fcm-sender";
import { createServiceSupabaseClient, type Env } from "./supabase";

export async function statusFirebasePush(env: Env) {
  const conta = await carregarContaFCM(env, true);
  const db=createServiceSupabaseClient(env);
  const [tokens,registro]=await Promise.all([
    db.from("android_push_tokens").select("id",{count:"exact",head:true}),
    db.from("logs_alteracoes").select("created_at,detalhes").eq("acao","validou_firebase_push").eq("entidade_id","web_push").order("created_at",{ascending:false}).limit(1).maybeSingle(),
  ]);
  const fingerprint=conta?await fingerprintFCM(conta):null;
  const validado=Boolean(fingerprint&&!registro.error&&registro.data?.detalhes?.fingerprint===fingerprint&&registro.data?.detalhes?.validado===true);
  return { configurado:Boolean(conta),projeto:conta?.project_id||null,validado,
    dispositivos:tokens.error?null:tokens.count??0,dispositivosDisponiveis:!tokens.error,
    ultimaVerificacao:validado?registro.data?.created_at:null,entregaComprovada:false };
}
export async function statusCanaisPush(env: Env) {
  const [subject,publicKey,privateKey,firebase,pausado,web]=await Promise.all([
    obterCredencialParaValidacao(env,"web_push","vapid_subject"),obterCredencialParaValidacao(env,"web_push","vapid_public_key"),
    obterCredencialParaValidacao(env,"web_push","vapid_private_key"),statusFirebasePush(env),integracaoDesativada(env,"web_push"),
    createServiceSupabaseClient(env).from("web_push_subscriptions").select("id",{count:"exact",head:true}),
  ]);
  const webConfigurado=Boolean(subject&&publicKey&&privateKey);
  return { compartilhado:true,pausado,web:{configurado:webConfigurado,dispositivos:web.error?null:web.count??0},firebase,
    dispositivos:web.error||firebase.dispositivos===null?null:(web.count??0)+firebase.dispositivos,
    configurado:!pausado&&(webConfigurado||firebase.configurado),templatesCompartilhados:true };
}
