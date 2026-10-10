/**
 * A ausência comprovada da notificação é diferente de falha de leitura.
 * Uma falha do PostgREST não pode marcar mensagem existente como ausente.
 */
export function avisoConsultado<T>(resultado: { data: T | null; error?: unknown }): T | null {
  if (resultado.error) throw new Error("PUSH_NOTIFICACAO_CONSULTA_FALHOU");
  return resultado.data;
}

/** Erro de escrita nunca significa status do push persistido. */
export function estadoPushConfirmado(resultado: { error?: unknown }) {
  if (resultado.error) throw new Error("PUSH_STATUS_PERSISTENCIA_FALHOU");
}
