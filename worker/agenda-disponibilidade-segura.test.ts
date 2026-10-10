import { describe, expect, it } from "vitest";
import { filtrarDatasCirurgiaConfirmadas } from "./agenda-disponibilidade-segura";

const datas = [
  { id: "a", data: "2026-11-15", vagas_totais: 2 },
  { id: "b", data: "2026-12-15", vagas_totais: 1 },
];
const ocupacao = () => new Map<string, number>([["2026-11-15", 1], ["2026-12-15", 0]]);
const comprometido = () => new Map<string, number>([["2026-11", 65000], ["2026-12", 15000]]);
const filtrar = (comp = comprometido(), dataMinima: string | null = "2026-11-01", consultasOk = true, agenda = datas) =>
  filtrarDatasCirurgiaConfirmadas(agenda, ocupacao(), comp, dataMinima, 20000, 100000, consultasOk);

describe("agenda cirúrgica: não mostrar vagas sem dados confirmados", () => {
  it("preserva lista e vagas para consultas válidas", () => {
    expect(filtrar()).toEqual([
      { id: "a", data: "2026-11-15", vagasRestantes: 1 },
      { id: "b", data: "2026-12-15", vagasRestantes: 1 },
    ]);
  });
  it("oculta todas as opções ao detectar erro na consulta de piso/vagas/agenda", () => {
    expect(filtrar(comprometido(), "2026-11-01", false)).toEqual([]);
  });
  it("ausência de resposta da RPC mensal nunca equivale a gasto zero", () => {
    const parcial = new Map<string, number>([["2026-12", 15000]]);
    expect(filtrar(parcial)).toEqual([{ id: "b", data: "2026-12-15", vagasRestantes: 1 }]);
    expect(filtrar(new Map())).toEqual([]);
  });
  it("oculta mês quando limite financeiro de 100 mil estiver excedido", () => {
    expect(filtrar(new Map([["2026-11", 90000], ["2026-12", 15000]]))).toEqual([
      { id: "b", data: "2026-12-15", vagasRestantes: 1 },
    ]);
  });
  it("mantém mínimo de dias autorizado pelo banco", () => {
    expect(filtrar(comprometido(), "2026-12-01")).toEqual([
      { id: "b", data: "2026-12-15", vagasRestantes: 1 },
    ]);
  });
  it("datas inexistentes do catálogo ou piso inválido não liberam agendamento", () => {
    expect(filtrar(comprometido(), "2026-02-30")).toEqual([]);
    expect(filtrar(comprometido(), "2026-11-01", true, [
      { id: "c", data: "2026-11-31", vagas_totais: 1 },
    ])).toEqual([]);
  });
  it("valores não finitos ou negativos não liberam meses", () => {
    expect(filtrar(new Map([["2026-11", NaN], ["2026-12", -1]]))).toEqual([]);
    expect(filtrarDatasCirurgiaConfirmadas(datas, ocupacao(), comprometido(), "2026-11-01", NaN, 100000, true)).toEqual([]);
  });
  it("não oferece datas já lotadas", () => {
    expect(filtrarDatasCirurgiaConfirmadas(datas, new Map([["2026-11-15", 2], ["2026-12-15", 1]]), comprometido(), "2026-11-01", 20000, 100000, true)).toEqual([]);
  });
});
