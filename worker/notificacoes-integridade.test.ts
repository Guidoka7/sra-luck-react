import { describe, expect, it } from "vitest";
import { avisoConsultado, estadoPushConfirmado } from "./notificacoes-integridade";

describe("integridade da entrega de notificações", () => {
  it("notificação ausente de fato pode ser tratada como sem_notificacao", () => {
    expect(avisoConsultado({ data: null, error: null })).toBeNull();
  });
  it("falha da consulta de notificação não se confunde com inexistência", () => {
    expect(() => avisoConsultado({ data: null, error: { code: "DB_TIMEOUT" } })).toThrow("PUSH_NOTIFICACAO_CONSULTA_FALHOU");
  });
  it("dados válidos são preservados integralmente", () => {
    const aviso = { titulo: "Exemplo", mensagem: "Atualização", destino: "agenda" };
    expect(avisoConsultado({ data: aviso, error: null })).toBe(aviso);
  });
  it("PostgREST resolvido com error não confirma mudança de status do push", () => {
    expect(() => estadoPushConfirmado({ error: { code: "DB_UNAVAILABLE" } })).toThrow("PUSH_STATUS_PERSISTENCIA_FALHOU");
    expect(() => estadoPushConfirmado({ error: null })).not.toThrow();
  });
});
