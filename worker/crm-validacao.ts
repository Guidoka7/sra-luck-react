type Registro = Record<string, unknown>;

export type DepsValidacaoCrm = {
  reservar: () => Promise<boolean>;
  liberar: () => Promise<void>;
  ler: (recurso: "deals" | "contacts", desde: string, limite: number) => Promise<Registro[]>;
  gravar: (negociacoes: Registro[], contatos: Registro[], vistaEm: string) => Promise<void>;
  registrar: (resultado: ResultadoValidacaoCrm) => Promise<void>;
  agora?: () => number;
};
export type ResultadoValidacaoCrm = {
  ok: true;
  desde: string;
  validadaEm: string;
  negociacoes: number;
  contatos: number;
  limitePorRecurso: number;
  varreduraCompleta: false;
};

/** Diagnóstico incremental limitado; não avança cursores da carga completa nem cria vendas. */
export async function validarCrmIncremental(deps: DepsValidacaoCrm, desde?: string) {
  const agora = (deps.agora ?? Date.now)();
  const inicio = desde === undefined ? agora - 24 * 60 * 60_000 : Date.parse(desde);
  if (!Number.isFinite(inicio) || inicio > agora || agora - inicio > 7 * 24 * 60 * 60_000) {
    throw new Error("CRM_VALIDACAO_PERIODO_INVALIDO");
  }
  if (!(await deps.reservar())) throw new Error("CRM_VALIDACAO_EM_ANDAMENTO");
  try {
    const limite = 5;
    const dataInicio = new Date(inicio).toISOString();
    // Uma página por recurso. Não há fallback para leitura completa se o RD recusar o filtro.
    const negociacoes = (await deps.ler("deals", dataInicio, limite)).slice(0, limite);
    const contatos = (await deps.ler("contacts", dataInicio, limite)).slice(0, limite);
    const validadaEm = new Date((deps.agora ?? Date.now)()).toISOString();
    await deps.gravar(negociacoes, contatos, validadaEm);
    const resultado: ResultadoValidacaoCrm = {
      ok: true, desde: dataInicio, validadaEm,
      negociacoes: negociacoes.length, contatos: contatos.length,
      limitePorRecurso: limite, varreduraCompleta: false,
    };
    await deps.registrar(resultado);
    return resultado;
  } finally {
    await deps.liberar();
  }
}
