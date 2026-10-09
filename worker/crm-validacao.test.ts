import { describe, expect, it, vi } from "vitest";
import { validarCrmIncremental, type DepsValidacaoCrm } from "./crm-validacao";

const agora = Date.parse("2026-10-08T12:00:00Z");
function deps(): DepsValidacaoCrm {
  return {
    reservar: vi.fn(async () => true), liberar: vi.fn(async () => undefined),
    ler: vi.fn(async () => Array.from({ length: 12 }, (_, i) => ({ id: String(i) }))),
    gravar: vi.fn(async () => undefined), registrar: vi.fn(async () => undefined), agora: () => agora,
  };
}
describe("validação incremental limitada do CRM", () => {
  it("lê somente uma página por recurso e persiste no máximo dez registros", async () => {
    const d = deps();
    const r = await validarCrmIncremental(d);
    expect(r).toMatchObject({ negociacoes: 5, contatos: 5, varreduraCompleta: false });
    expect(d.ler).toHaveBeenCalledTimes(2);
    expect(d.ler).toHaveBeenNthCalledWith(1, "deals", "2026-10-07T12:00:00.000Z", 5);
    expect(d.gravar).toHaveBeenCalledWith(expect.arrayContaining([{ id: "4" }]), expect.arrayContaining([{ id: "4" }]), "2026-10-08T12:00:00.000Z");
    expect(d.liberar).toHaveBeenCalledOnce();
  });
  it.each(["data inválida", "2026-09-01", "2026-10-09"])("rejeita período %s antes de ler o RD", async (desde) => {
    const d = deps();
    await expect(validarCrmIncremental(d, desde)).rejects.toThrow("PERIODO_INVALIDO");
    expect(d.reservar).not.toHaveBeenCalled();
    expect(d.ler).not.toHaveBeenCalled();
  });
  it("não executa nem libera a trava de outra validação", async () => {
    const d = deps(); d.reservar = vi.fn(async () => false);
    await expect(validarCrmIncremental(d)).rejects.toThrow("EM_ANDAMENTO");
    expect(d.ler).not.toHaveBeenCalled(); expect(d.liberar).not.toHaveBeenCalled();
  });
  it("filtro recusado não dispara carga completa nem grava um sucesso", async () => {
    const d = deps(); d.ler = vi.fn(async () => { throw new Error("RD_INCREMENTAL_RECUSADO"); });
    await expect(validarCrmIncremental(d)).rejects.toThrow("RD_INCREMENTAL_RECUSADO");
    expect(d.ler).toHaveBeenCalledOnce(); expect(d.gravar).not.toHaveBeenCalled();
    expect(d.registrar).not.toHaveBeenCalled(); expect(d.liberar).toHaveBeenCalledOnce();
  });
  it("falha de persistência não registra sincronização como concluída", async () => {
    const d = deps(); d.gravar = vi.fn(async () => { throw new Error("banco indisponível"); });
    await expect(validarCrmIncremental(d)).rejects.toThrow("banco indisponível");
    expect(d.registrar).not.toHaveBeenCalled(); expect(d.liberar).toHaveBeenCalledOnce();
  });
});
