import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AgendaTab } from "./AgendaTab";
import { deveMostrarEscolhaCusteio, etapaAgenda, passoDaTrilha, statusAgenda } from "@/components/cliente/agenda/agendaEtapa";

const base = {
  agendamentoAtivo: null,
  agendamentoConcluido: null,
  podeAgendar: true,
  agendaLiberada: false,
  statusRevisaoFinanceira: "aprovada" as const,
  custeioAprovado: false,
};

describe("AgendaTab — transição para Etapa 3", () => {
  it("abre a escolha de pagamento assim que o levantamento é aprovado, mesmo antes de agenda_liberada", () => {
    expect(deveMostrarEscolhaCusteio("aprovada", false)).toBe(true);
    expect(statusAgenda(base).label).toBe("Etapa 3 de 4");
  });

  it("mantém Etapa 2 enquanto o levantamento ainda não foi aprovado", () => {
    expect(deveMostrarEscolhaCusteio("pendente", false)).toBe(false);
    expect(statusAgenda({ ...base, statusRevisaoFinanceira: "pendente" }).label).toBe("Etapa 2 de 4");
  });

  it("só mostra Etapa 4 quando a forma já foi escolhida e o calendário está liberado", () => {
    expect(statusAgenda({ ...base, custeioAprovado: true, agendaLiberada: false }).label).toBe("Etapa 3 de 4");
    expect(statusAgenda({ ...base, custeioAprovado: true, agendaLiberada: true }).label).toBe("Etapa 4 de 4");
  });

  it("preserva o estado de ajuste quando o levantamento foi recusado", () => {
    expect(statusAgenda({ ...base, statusRevisaoFinanceira: "recusada" }).label).toBe("Ajuste necessário");
  });
});

describe("AgendaTab — após a assinatura", () => {
  const props = {
    ...base,
    datasDisponiveis: [],
    quantidadeParcelas: 12,
    parcelasPagas: 12,
    liberacaoFinanceiraSolicitada: true,
    confirmando: false,
    onEscolherData: () => {},
  };
  const agendamento = { id: "termos-1", data: "2026-09-21", horario: "10:00", dataCirurgia: null };

  it("avança para a agenda cirúrgica sem repetir o card de confirmação dos termos", () => {
    const html = renderToStaticMarkup(createElement(AgendaTab, {
      ...props,
      agendamentoAtivo: { ...agendamento, termosAssinadosEm: "2026-09-22T12:30:00Z" },
    }));
    expect(html).toContain("Agenda cirúrgica");
    expect(html).not.toContain("Assinatura dos termos agendada");
    expect(html).not.toContain("Assinatura confirmada");
    expect(html).not.toContain("Sua assinatura foi confirmada");
    expect(html).not.toContain("22/09/2026 às 09:30");
    expect(html).not.toContain("Horário confirmado:");
    expect(html).not.toContain("Custeio confirmado");
  });

  it("não reexibe a confirmação dos termos em agendamentos concluídos legados", () => {
    const html = renderToStaticMarkup(createElement(AgendaTab, { ...props, agendamentoConcluido: agendamento }));
    expect(html).toContain("Agenda cirúrgica");
    expect(html).toContain("Acompanhe a liberação da agenda");
    expect(html).not.toContain("Assinatura confirmada");
    expect(html).not.toContain("Sua assinatura foi confirmada");
    expect(html).not.toContain("21/09/2026 às 10:00");
  });

  it("não trata uma data agendada como assinatura já realizada", () => {
    const html = renderToStaticMarkup(createElement(AgendaTab, { ...props, agendamentoAtivo: agendamento }));
    expect(html).toContain("Assinatura dos termos agendada");
    expect(html).not.toContain("Assinatura confirmada");
  });
});

describe("AgendaTab — subfluxos reais escolhidos pelo Admin", () => {
  const props = {
    ...base,
    onIrFinanceiro: () => {},
    datasDisponiveis: [],
    quantidadeParcelas: 12,
    parcelasPagas: 12,
    liberacaoFinanceiraSolicitada: true,
    confirmando: false,
    onEscolherData: () => {},
  };
  const cirurgia = {
    id: "termos-real",
    data: "2026-10-21",
    horario: "09:30",
    dataCirurgia: "2026-12-10",
    termosAssinadosEm: "2026-10-21T12:30:00Z",
    quitacaoStatus: "paga" as const,
  };

  it("ao voltar para parcelas renderiza o financeiro original e NUNCA avisa sobre alteração administrativa", () => {
    const html = renderToStaticMarkup(createElement(AgendaTab, {
      ...props, agendamentoAtivo: cirurgia,
      snapshot: { etapaOperacional: { etapa: "preEligibility", fluxo: "percentual" } } as never,
    }));
    expect(html).toContain("Continue com suas parcelas");
    expect(html).toContain("Ver minhas parcelas");
    expect(html).not.toContain("Etapa atualizada pela equipe");
    expect(html).not.toContain("O acompanhamento foi direcionado");
    expect(html).not.toContain("Exibir parcelas pagas");
    expect(html).not.toContain("Etapa atualizada");
    expect(html).not.toContain("Seu grande dia já tem data");
    expect(html).not.toContain("cirurgia anteriormente registrada");
  });

  it("para levantamento exibe conferência original, não um cartão genérico", () => {
    const html = renderToStaticMarkup(createElement(AgendaTab, {
      ...props, snapshot: { etapaOperacional: { etapa: "financialReview", fluxo: "levantamento" } } as never,
    }));
    expect(html).toContain("Levantamento em andamento");
    expect(html).toContain("Levantamento financeiro em andamento");
    expect(html).not.toContain("Etapa atualizada pela equipe");
    expect(html).not.toContain("Novos agendamentos e confirmações dependem");
  });

  it("quando a agenda real está liberada exibe opção do calendário dos termos", () => {
    const html = renderToStaticMarkup(createElement(AgendaTab, {
      ...props,
      datasDisponiveis: [{ id:"dia1", data:"2099-04-05", vagasRestantes:1,
        horarios:[{id:"dia1",horario:"09:00",vagasRestantes:1}] }],
      snapshot: { etapaOperacional: { etapa: "termsConfirmed", fluxo: "data" } } as never,
    }));
    expect(html).toContain("Escolha sua data");
    expect(html).toContain('aria-label="Mês anterior"');
    expect(html).not.toContain("Etapa atualizada pela equipe");
  });

  it("ocultar agenda retira calendário sem mudar a etapa ou comprovantes", () => {
    const html = renderToStaticMarkup(createElement(AgendaTab, {
      ...props,
      datasDisponiveis: [{id:"d",data:"2099-04-05",vagasRestantes:1,
        horarios:[{id:"d",horario:"09:00",vagasRestantes:1}]}],
      snapshot: {etapaOperacional:{etapa:"termsConfirmed",fluxo:"data",exibicaoAgenda:"ocultar"}} as never,
    }));
    expect(html).toContain("Escolha sua data");
    expect(html).not.toContain('aria-label="Mês anterior"');
    expect(html).not.toContain(">Sua agenda<");
  });

  it("exibir agenda bloqueada informa a pendência mas não publica datas clicáveis", () => {
    const html = renderToStaticMarkup(createElement(AgendaTab, {
      ...props,
      agendaLiberada:false,
      snapshot: {etapaOperacional:{etapa:"financialReview",fluxo:"custeio_analise",exibicaoAgenda:"mostrar"}} as never,
    }));
    expect(html).toContain("Agenda temporariamente bloqueada");
    expect(html).not.toContain('aria-label="Mês anterior"');
    expect(html).not.toContain("Etapa atualizada pela equipe");
  });

  it("registro antigo sem subfluxo não injeta informativo administrativo no app", () => {
    const html = renderToStaticMarkup(createElement(AgendaTab, {
      ...props, agendamentoAtivo: cirurgia,
      snapshot: { etapaOperacional: { etapa: "preEligibility" } } as never,
    }));
    expect(html).toContain("Seu grande dia já tem data");
    expect(html).not.toContain("Etapa atualizada pela equipe");
    expect(html).not.toContain("O acompanhamento foi direcionado");
  });
});

describe("AgendaTab — reagendamento controlado pela equipe", () => {
  const props = {
    ...base,
    agendaLiberada: true,
    custeioAprovado: true,
    datasDisponiveis: [{ id: "nova-data", data: "2099-10-24", vagasRestantes: 2, horarios: [
      { id: "nova-data", horario: "09:00", vagasRestantes: 1 },
      { id: "nova-data", horario: "09:30", vagasRestantes: 1 },
    ] }],
    quantidadeParcelas: 12,
    parcelasPagas: 12,
    liberacaoFinanceiraSolicitada: true,
    confirmando: false,
    onEscolherData: () => {},
  };
  const ativo = {
    id: "termos-original",
    data: "2026-10-21",
    horario: "09:30",
    dataCirurgia: null,
    termosAssinadosEm: null,
    comparecimentoStatus: "pendente" as const,
    quitacaoStatus: "pendente" as const,
  };

  it("mantém o primeiro agendamento confirmado mesmo quando a data chegou ou passou", () => {
    const html = renderToStaticMarkup(createElement(AgendaTab, { ...props, agendamentoAtivo: ativo }));
    expect(html).toContain("Seu horário está reservado");
    expect(html).toContain("Assinatura dos termos agendada");
    expect(html).not.toContain("Agora · Reagendamento");
    expect(html).not.toContain("Reagendar assinatura dos termos");
  });

  it("aguarda orientação após registro de ausência, sem liberar calendário antes da decisão", () => {
    const html = renderToStaticMarkup(createElement(AgendaTab, {
      ...props,
      snapshot: { decisaoReagendamentoPendente: true } as never,
    }));
    expect(html).toContain("Estamos verificando o seu agendamento");
    expect(html).not.toContain("Reagendar assinatura dos termos");
    expect(html).not.toContain('aria-label="Mês anterior"');
  });

  it("somente depois da decisão explícita de liberar no app exibe calendário e aviso", () => {
    const html = renderToStaticMarkup(createElement(AgendaTab, {
      ...props,
      snapshot: { retornoTermos: { motivo: "ausencia", dataTermos: "2026-10-21" } } as never,
    }));
    expect(html).toContain("Reagendar assinatura dos termos");
    expect(html).toContain("Nossa equipe liberou uma nova escolha de data");
    expect(html).toContain("Data anterior da assinatura");
    expect(html).toContain('aria-label="Mês anterior"');
  });

  it("depois do reagendamento feito pelo Admin exibe apenas a nova confirmação", () => {
    const html = renderToStaticMarkup(createElement(AgendaTab, {
      ...props,
      agendamentoAtivo: { ...ativo, data: "2099-10-24", horario: "12:00" },
      snapshot: { reagendamentoAdmin: true } as never,
    }));
    expect(html).toContain("Sua assinatura foi reagendada");
    expect(html).toContain("Nova data da assinatura");
    expect(html).toContain("12:00");
    expect(html).not.toContain("Reagendar assinatura dos termos");
    expect(html).not.toContain('aria-label="Mês anterior"');
  });

  it("não oferece nova escolha quando a assinatura ocorreu e só falta a quitação", () => {
    const html = renderToStaticMarkup(createElement(AgendaTab, {
      ...props, agendamentoConcluido: {
        ...ativo, termosAssinadosEm: "2026-10-21T12:30:00Z", comparecimentoStatus: "compareceu" as const,
      },
    }));
    expect(html).toContain("Estamos verificando o seu agendamento");
    expect(html).not.toContain('aria-label="Mês anterior"');
  });

  it("segue para etapa cirúrgica após as duas confirmações", () => {
    const html = renderToStaticMarkup(createElement(AgendaTab, {
      ...props,
      agendamentoConcluido: {
        ...ativo, termosAssinadosEm: "2026-10-21T12:30:00Z",
        comparecimentoStatus: "compareceu" as const, quitacaoStatus: "paga" as const,
      },
    }));
    expect(html).toContain("Agenda cirúrgica");
    expect(html).not.toContain("Reagendar assinatura dos termos");
  });
});

describe("AgendaTab — falha de configuração dos horários", () => {
  const props = {
    ...base,
    agendaLiberada: true,
    custeioAprovado: true,
    datasDisponiveis: [],
    quantidadeParcelas: 12,
    parcelasPagas: 12,
    liberacaoFinanceiraSolicitada: true,
    confirmando: false,
    onEscolherData: () => {},
  };

  it("não confunde coluna ausente com indisponibilidade real no reagendamento", () => {
    const html = renderToStaticMarkup(createElement(AgendaTab, {
      ...props,
      snapshot: {
        retornoTermos: { motivo: "ausencia", dataTermos: "2026-10-20" },
        erroDisponibilidadeTermos: "horarios_nao_configurados",
      } as never,
    }));
    expect(html).toContain("A equipe está finalizando a configuração dos horários");
    expect(html).not.toContain("Ainda não há datas disponíveis para reagendamento");
    expect(html).not.toContain('aria-label="Mês anterior"');
  });

  it("informa falha de consulta sem oferecer agendamento indevido", () => {
    const html = renderToStaticMarkup(createElement(AgendaTab, {
      ...props,
      snapshot: { erroDisponibilidadeTermos: "falha_consulta" } as never,
    }));
    expect(html).toContain("Não foi possível consultar os horários neste momento");
    expect(html).not.toContain("Ainda não há datas disponíveis no momento");
    expect(html).not.toContain('aria-label="Mês anterior"');
  });
});

describe("AgendaTab — cirurgia confirmada", () => {
  it.each(["agendamentoAtivo", "agendamentoConcluido"] as const)("mostra somente a cirurgia registrada em %s", (campo) => {
    const html = renderToStaticMarkup(createElement(AgendaTab, {
      ...base,
      datasDisponiveis: [],
      quantidadeParcelas: 12,
      parcelasPagas: 12,
      liberacaoFinanceiraSolicitada: true,
      confirmando: false,
      onEscolherData: () => {},
      [campo]: { id: "termos-1", data: "2026-09-22", horario: "09:30", dataCirurgia: "2026-09-23", termosAssinadosEm: "2026-09-22T12:30:00Z" },
    }));
    expect(html).toContain("Seu grande dia já tem data!");
    expect(html).toContain("Cirurgia confirmada");
    expect(html).toMatch(/datetime="2026-09-23"/i);
    expect(html).toContain("23 de setembro de 2026");
    expect(html).not.toContain("Termos assinados");
    expect(html).not.toContain("Assinatura confirmada");
    expect(html).not.toContain("09:30");
    expect(html).not.toContain("2026-09-22");
    expect(html).not.toContain("Alterar data");
    expect(html).not.toContain("<button");
  });
});

describe("AgendaTab — etapa atual do fluxo", () => {
  const estado = { ...base, liberacaoFinanceiraSolicitada: false };
  it("segue a ordem real do fluxo até a cirurgia", () => {
    expect(etapaAgenda({ ...estado, podeAgendar: false, statusRevisaoFinanceira: null })).toBe("percentual");
    expect(etapaAgenda({ ...estado, statusRevisaoFinanceira: null })).toBe("elegivel");
    expect(etapaAgenda({ ...estado, statusRevisaoFinanceira: "pendente", liberacaoFinanceiraSolicitada: true })).toBe("levantamento");
    expect(etapaAgenda({ ...estado, statusRevisaoFinanceira: "recusada" })).toBe("ajuste");
    expect(etapaAgenda(estado)).toBe("pagamento");
    expect(etapaAgenda({ ...estado, custeioAprovado: true })).toBe("custeio_analise");
    expect(etapaAgenda({ ...estado, custeioAprovado: true, agendaLiberada: true })).toBe("data");
    const agendamento = { id: "a", data: "2026-10-01", horario: "10:00", dataCirurgia: null };
    expect(etapaAgenda({ ...estado, agendamentoAtivo: agendamento })).toBe("termos_agendados");
    expect(etapaAgenda({ ...estado, agendamentoConcluido: agendamento })).toBe("termos_assinados");
    expect(etapaAgenda({ ...estado, agendamentoConcluido: { ...agendamento, dataCirurgia: "2026-11-01" } })).toBe("cirurgia");
  });

  it("marca a trilha no passo correspondente", () => {
    expect(passoDaTrilha("percentual")).toBe(0);
    expect(passoDaTrilha("custeio_analise")).toBe(2);
    expect(passoDaTrilha("termos_agendados")).toBe(3);
    expect(passoDaTrilha("cirurgia")).toBe(5);
  });

  it("oferece o atalho para a forma de pagamento na etapa 3", () => {
    const html = renderToStaticMarkup(createElement(AgendaTab, {
      ...base, datasDisponiveis: [], quantidadeParcelas: 12, parcelasPagas: 8, liberacaoFinanceiraSolicitada: true, confirmando: false, onEscolherData: () => {},
    }));
    expect(html).toContain("Escolher forma de pagamento");
  });
});

