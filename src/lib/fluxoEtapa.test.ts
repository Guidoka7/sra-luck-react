import { describe, expect, it } from "vitest";
import { disponibilidadeFluxo, fluxoValido, obterFluxo, resolverProgressao, FLUXOS_REAIS, PREVIAS_CLIENTE_FLUXO, type FluxoContexto } from "./fluxoEtapa";

const base: FluxoContexto = {
  parcelasPagas: 2, parcelasNecessarias: 3,
  solicitacaoFinanceira: false, statusRevisaoFinanceira: "pendente",
  custeioEscolhido: false, agendaTermosLiberada: false,
  termosAtivos: false, assinaturaConfirmada: false,
  quitacaoConfirmada: false, agendaCirurgicaLiberada: false, cirurgiaAgendada: false,
};

describe("Subfluxos reais da jornada", () => {
  it("restringe as liberações às confirmações existentes", () => {
    expect(disponibilidadeFluxo("data",base)).toContain("A aprovação");
    expect(disponibilidadeFluxo("termos_agendados",base)).toContain("agendamento real");
    expect(disponibilidadeFluxo("prazo_cirurgia",base)).toContain("assinatura");
    expect(disponibilidadeFluxo("agenda_cirurgia",base)).toContain("liberada");
    expect(disponibilidadeFluxo("cirurgia",base)).toContain("Cadastre");
    expect(disponibilidadeFluxo("percentual",base)).toBeNull();
    expect(disponibilidadeFluxo("elegivel",{...base,parcelasPagas:3})).toBeNull();
  });
  it("associa os subfluxos somente às suas etapas", () => {
    expect(obterFluxo("levantamento").etapa).toBe("financialReview");
    expect(obterFluxo("data").etapa).toBe("termsConfirmed");
    expect(obterFluxo("agenda_cirurgia").etapa).toBe("financialRelease");
    expect(fluxoValido("hack")).toBe(false);
  });
  it("não salta do financeiro para cirurgia antiga sem novos marcos", () => {
    const dados = {
      parcelasPagas:3, parcelasIniciais:3, parcelasNecessarias:3,
      solicitacaoEm:"2026-10-01T12:00:00Z",
      revisaoStatus:"aprovada", revisaoAtualizadaEm:"2026-10-10T12:00:00Z",
      custeioAtualizadoEm:"2026-10-10T12:00:00Z", custeioStatus:"aprovada",
      termosCriadosEm:"2026-10-10T12:00:00Z",
      assinaturaEm:"2026-10-10T13:00:00Z",quitacaoEm:"2026-10-10T13:30:00Z",
      liberacaoCirurgicaEm:"2026-10-18T13:30:00Z",cirurgiaEscolhidaEm:"2026-10-19T13:00:00Z",
      conclusaoEm:null,agendaTermosLiberada:true,
    };
    expect(resolverProgressao("percentual","2026-10-21T12:00:00Z",dados)).toBe("percentual");
    expect(resolverProgressao("levantamento","2026-10-21T12:00:00Z",dados)).toBe("levantamento");
    expect(resolverProgressao("data","2026-10-21T12:00:00Z",dados)).toBe("data");
  });
  it("libera o próximo subfluxo somente após o marco certo", () => {
    const t="2026-10-21T12:00:00Z";
    const dados = {
      parcelasPagas:3, parcelasIniciais:2, parcelasNecessarias:3,
      solicitacaoEm:null, revisaoStatus:"pendente", revisaoAtualizadaEm:null,
      custeioAtualizadoEm:null,custeioStatus:null,
      termosCriadosEm:null,assinaturaEm:null,quitacaoEm:null,
      liberacaoCirurgicaEm:null,cirurgiaEscolhidaEm:null,conclusaoEm:null,
      agendaTermosLiberada:false,
    };
    expect(resolverProgressao("percentual",t,dados)).toBe("elegivel");
    expect(resolverProgressao("elegivel",t,{...dados,solicitacaoEm:"2026-10-22T12:00:00Z"})).toBe("levantamento");
    expect(resolverProgressao("levantamento",t,{...dados,revisaoStatus:"aprovada",revisaoAtualizadaEm:"2026-10-22T12:00:00Z"})).toBe("pagamento");
    expect(resolverProgressao("data",t,{...dados,termosCriadosEm:"2026-10-24T12:00:00Z"})).toBe("termos_agendados");
    expect(resolverProgressao("termos_agendados",t,{...dados,assinaturaEm:"2026-10-24T12:00:00Z",quitacaoEm:"2026-10-24T12:00:00Z"})).toBe("prazo_cirurgia");
    expect(resolverProgressao("prazo_cirurgia",t,{...dados,liberacaoCirurgicaEm:"2026-10-28T12:00:00Z"})).toBe("agenda_cirurgia");
  });
  it("inclui uma prévia original para cada fluxo habilitável sem recados administrativos à cliente", () => {
    expect(Object.keys(PREVIAS_CLIENTE_FLUXO).sort()).toEqual(FLUXOS_REAIS.map((f) => f.id).sort());
    for (const fluxo of FLUXOS_REAIS) {
      const previa = PREVIAS_CLIENTE_FLUXO[fluxo.id];
      expect(previa.titulo.length).toBeGreaterThan(7);
      expect(previa.texto.length).toBeGreaterThan(15);
      expect(previa.elemento.length).toBeGreaterThan(12);
      expect([previa.titulo,previa.texto,previa.elemento].join(" ")).not.toMatch(/etapa atualizada|direcionad[ao] pela equipe|movimenta[cç][aã]o/i);
    }
  });
  it("preserva a etapa anterior até um novo fato real depois da intervenção", () => {
    const inicio="2026-10-21T12:00:00Z";
    const d = {
      parcelasPagas:3,parcelasIniciais:3,parcelasNecessarias:3,
      solicitacaoEm:"2026-10-10T12:00:00Z",revisaoStatus:"aprovada",revisaoAtualizadaEm:"2026-10-10T12:00:00Z",
      custeioAtualizadoEm:"2026-10-10T12:00:00Z",custeioStatus:"aprovada",
      termosCriadosEm:"2026-10-10T12:00:00Z",
      assinaturaEm:"2026-10-10T13:00:00Z",quitacaoEm:"2026-10-10T13:30:00Z",
      liberacaoCirurgicaEm:"2026-10-18T13:30:00Z",cirurgiaEscolhidaEm:"2026-10-19T13:00:00Z",
      conclusaoEm:null,agendaTermosLiberada:true,
    };
    expect(resolverProgressao("percentual",inicio,d)).toBe("percentual");
    expect(resolverProgressao("data",inicio,d)).toBe("data");
    expect(resolverProgressao("percentual",inicio,{...d,parcelasPagas:4,parcelasNecessarias:4})).toBe("elegivel");
  });
});
