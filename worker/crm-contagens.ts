/**
 * Contagem exata das negociações de TODOS os funis do RD, detalhada por status, etapa,
 * responsável e mês de criação.
 *
 * O RD não informa totais e aceita 120 consultas/min. Contar cada combinação (status × etapa ×
 * responsável × mês) custaria centenas de consultas; aqui as negociações são lidas uma única vez,
 * página por página (100 por página, em ordem de criação), e todas as contagens saem da mesma
 * leitura. A varredura roda em etapas (só quando não há importação em andamento), guarda a posição
 * em integracao_catalogos (crm_contagens) e roda uma vez por dia: incremental (só o alterado no RD),
 * completa só com o espelho vazio ou a cada 30 dias (migration_126). Cada consulta
 * filtra created_at >= posição, então nunca encosta no limite de 10 mil registros por filtro.
 * A mesma leitura grava o espelho do RD (crm-espelho): cada negociação e, depois dos funis,
 * todos os contatos.
 */
import { createServiceSupabaseClient, type Env } from "./supabase";
import { dataRdql, listarSeguro, objectValue, paginaContatos, paginaContatosAlterados, paginaDeals, paginaDealsAlteradas, stringValue, TAMANHO_PAGINA_RD } from "./rd-station-readonly";
import { gravarContatos, gravarNegociacoes, limparEspelho } from "./crm-espelho";

type Json = Record<string, any>;
type Db = ReturnType<typeof createServiceSupabaseClient>;

export type ContagemFunil = {
  total: number;
  status: Record<string, number>;
  etapas: Record<string, number>;
  responsaveis: Record<string, number>;
  meses: Record<string, number>;
};

export type EstadoContagens = {
  passada: string;
  iniciadaEm: string;
  concluidaEm: string | null;
  funis: string[];
  indice: number;
  desde: string | null;
  pagina: number;
  /** Já contadas no segundo de `desde` (a consulta seguinte as devolve de novo). */
  noLimite: string[];
  parcial: Record<string, ContagemFunil>;
  /** Nome de cada responsável (owner_id) no momento da contagem. */
  nomes: Record<string, string>;
  resultado: { atualizadoEm: string; porFunil: Record<string, ContagemFunil>; nomes: Record<string, string> } | null;
  /**
   * Depois dos funis, a mesma varredura lê todos os contatos do RD para o espelho (migration_122).
   * `semFiltroData`: o RD recusou o filtro por data e a leitura seguiu pelo número da página.
   */
  contatos?: { desde: string | null; pagina: number; noLimite: string[]; lidos: number; concluidos: boolean; semFiltroData?: boolean; semOrdem?: boolean; incompleta?: boolean };
  /** Negociações e contatos gravados no espelho nesta varredura. */
  espelho?: { negociacoes: number; contatos: number; concluidoEm: string | null; erro?: string | null };
  /** "completa": todos os funis e contatos; "incremental": só o alterado desde a varredura anterior (migration_126). */
  modo?: "completa" | "incremental";
  /** Início da última varredura completa concluída. */
  ultimaCompletaEm?: string | null;
  /** Incremental: data de alteração (RDQL) a partir da qual o RD é relido. */
  alteradasDesde?: string | null;
};

const CHAVE = "crm_contagens";
/** Uma varredura por dia (antes: a cada 6 h, sempre completa). */
export const VALIDADE_CONTAGENS_MS = 24 * 60 * 60_000;
/** Varredura completa (para apagar o que sumiu do RD) só uma vez a cada 30 dias. */
export const VARREDURA_COMPLETA_MS = 30 * 24 * 60 * 60_000;
/** Margem da incremental: relê o que mudou desde 15 min antes do início da varredura anterior. */
const MARGEM_INCREMENTAL_MS = 15 * 60_000;
/** Na incremental não há funil: uma única leitura de todas as negociações alteradas. */
const FUNIL_ALTERADAS = "*alteradas*";
const ORCAMENTO_MS = 150_000;

type Deps = {
  db?: Db;
  relogio?: () => number;
  orcamentoMs?: number;
  /** IDs de todos os funis do RD (padrão: catálogo). */
  funis?: () => Promise<string[]>;
  usuarios?: () => Promise<Json[]>;
  pagina?: (filtro: string, desde: string | null, pagina: number) => Promise<Json[]>;
  paginaContatos?: (desde: string | null, pagina: number, ordenar?: boolean) => Promise<Json[]>;
  /** Incremental: negociações e contatos alterados desde `desde`. */
  paginaAlteradas?: (desde: string | null, pagina: number) => Promise<Json[]>;
  paginaContatosAlterados?: (desde: string | null, pagina: number) => Promise<Json[]>;
  /** Contagem por funil calculada no banco a partir do espelho. */
  contagensEspelho?: () => Promise<Record<string, ContagemFunil>>;
  espelhoVazio?: () => Promise<boolean>;
};

const vazia = (): ContagemFunil => ({ total: 0, status: {}, etapas: {}, responsaveis: {}, meses: {} });
const somar = (m: Record<string, number>, chave: string) => { m[chave] = (m[chave] ?? 0) + 1; };

/** Soma uma negociação na contagem do funil. */
export function contar(c: ContagemFunil, deal: Json) {
  c.total++;
  somar(c.status, stringValue(deal.status) || "sem_status");
  somar(c.etapas, stringValue(deal.stage_id ?? objectValue(deal.stage).id) || "sem_etapa");
  somar(c.responsaveis, stringValue(deal.owner_id ?? objectValue(deal.owner).id) || "sem_responsavel");
  somar(c.meses, stringValue(deal.created_at).slice(0, 7) || "sem_data");
}

export async function lerContagens(db: Db): Promise<EstadoContagens | null> {
  const { data, error } = await db.from("integracao_catalogos").select("dados").eq("provedor", "rd_station").eq("chave", CHAVE).maybeSingle();
  // Falha de leitura não é cursor ausente: não reconstruir estado com dados
  // incompletos nem recomeçar a varredura dos 15 funis silenciosamente.
  if (error) throw new Error("CONTAGENS_CURSOR_LEITURA_FALHOU");
  const e = objectValue((data as Json | null)?.dados);
  return typeof e.passada === "string" && Array.isArray(e.funis) ? e as EstadoContagens : null;
}

async function salvar(db: Db, e: EstadoContagens) {
  const { error } = await db.from("integracao_catalogos").upsert({ provedor: "rd_station", chave: CHAVE, dados: e, atualizado_em: new Date().toISOString() }, { onConflict: "provedor,chave" });
  // PostgREST informa falha no campo error sem rejeitar a promise.
  // Nunca informar progresso concluído se o cursor não persistiu.
  if (error) throw new Error("CONTAGENS_CURSOR_GRAVACAO_FALHOU");
}

async function espelhoVazio(db: Db): Promise<boolean> {
  const { count, error } = await db.from("crm_rd_negociacoes").select("id", { count: "exact", head: true });
  return !error && (count ?? 0) === 0;
}

async function contagensDoEspelho(db: Db): Promise<Record<string, ContagemFunil>> {
  const { data, error } = await db.rpc("crm_contagens_do_espelho");
  if (error) throw new Error("CONTAGEM_ESPELHO_FALHOU");
  return (objectValue(data) ?? {}) as Record<string, ContagemFunil>;
}

async function funisDoCatalogo(db: Db): Promise<string[]> {
  const { data } = await db.from("integracao_catalogos").select("dados").eq("provedor", "rd_station").eq("chave", "crm_funis").maybeSingle();
  return ((objectValue((data as Json | null)?.dados).funis ?? []) as Json[]).map((f) => stringValue(f.id)).filter(Boolean);
}

/**
 * Avança a contagem dentro do orçamento.
 *
 * Varredura COMPLETA (todos os funis e todos os contatos, por data de criação) só quando o espelho está
 * vazio, nunca houve uma completa ou a última completa tem mais de 30 dias. Fora isso, uma vez por dia,
 * a varredura é INCREMENTAL: lê no RD só as negociações e os contatos alterados desde o início da
 * varredura anterior (com margem), grava no espelho e recalcula a contagem no banco
 * (crm_contagens_do_espelho), sem reler as 25 mil negociações. Antes recomeçava inteira a cada 6 h.
 */
export async function avancarContagens(env: Env, deps: Deps = {}) {
  const db = deps.db ?? createServiceSupabaseClient(env);
  const relogio = deps.relogio ?? Date.now;
  const prazo = relogio() + (deps.orcamentoMs ?? ORCAMENTO_MS);
  const { data: trava, error: erroTrava } = await db.rpc("integracao_tentar_trava", { p_nome: "crm_contagens", p_segundos: 240 });
  // A RPC retorna boolean: null + error não equivale a trava adquirida.
  if (erroTrava || (trava !== true && trava !== false)) throw new Error("CONTAGENS_TRAVA_AQUISICAO_FALHOU");
  if (trava === false) return { executada: false, motivo: "em_andamento" };
  try {
    let e = await lerContagens(db);
    const agora = new Date(relogio()).toISOString();
    if (!e || (e.concluidaEm && relogio() - Date.parse(e.concluidaEm) >= VALIDADE_CONTAGENS_MS)) {
      const usuarios = await (deps.usuarios ?? (() => listarSeguro(env, "users")))();
      const nomes = Object.fromEntries(usuarios.map((u) => [stringValue(u.id), stringValue(u.name)]).filter(([id, nome]) => id && nome));
      // Estado antigo (sem `modo`) concluído = varredura completa iniciada em iniciadaEm.
      const ultimaCompletaEm = e?.concluidaEm ? (e.modo === "incremental" ? e.ultimaCompletaEm ?? null : e.iniciadaEm) : null;
      const vazio = await (deps.espelhoVazio ?? (() => espelhoVazio(db)))();
      const incremental = Boolean(e?.concluidaEm && ultimaCompletaEm && !vazio && relogio() - Date.parse(ultimaCompletaEm) < VARREDURA_COMPLETA_MS);
      if (incremental && e) {
        const desde = dataRdql(new Date(Date.parse(e.iniciadaEm) - MARGEM_INCREMENTAL_MS).toISOString());
        e = {
          passada: crypto.randomUUID(), iniciadaEm: agora, concluidaEm: null, modo: "incremental", ultimaCompletaEm, alteradasDesde: desde,
          funis: [FUNIL_ALTERADAS], indice: 0, desde, pagina: 1, noLimite: [], parcial: {}, nomes, resultado: e.resultado ?? null,
          contatos: { desde, pagina: 1, noLimite: [], lidos: 0, concluidos: false },
          espelho: { negociacoes: 0, contatos: 0, concluidoEm: e.espelho?.concluidoEm ?? null, erro: null },
        };
      } else {
        const funis = await (deps.funis ?? (() => funisDoCatalogo(db)))();
        if (!funis.length) return { executada: false, motivo: "catalogo_vazio" };
        e = {
          passada: crypto.randomUUID(), iniciadaEm: agora, concluidaEm: null, modo: "completa", ultimaCompletaEm, funis, indice: 0, desde: null, pagina: 1, noLimite: [], parcial: {}, nomes, resultado: e?.resultado ?? null,
          contatos: { desde: null, pagina: 1, noLimite: [], lidos: 0, concluidos: false }, espelho: { negociacoes: 0, contatos: 0, concluidoEm: null },
        };
      }
    } else if (e.concluidaEm) {
      return { executada: false, motivo: "em_dia", atualizadoEm: e.resultado?.atualizadoEm ?? null };
    }
    const incremental = e.modo === "incremental";
    // Data que ordena e avança a leitura: criação (completa) ou alteração (incremental).
    const campoData = incremental ? "updated_at" : "created_at";
    const lerPagina = incremental
      ? (_f: string, d: string | null, p: number) => (deps.paginaAlteradas ?? ((dd: string | null, pp: number) => paginaDealsAlteradas(env, dd, pp)))(d, p)
      : deps.pagina ?? ((f: string, d: string | null, p: number) => paginaDeals(env, f, d, p));
    const lerContatos = incremental
      ? (d: string | null, p: number) => (deps.paginaContatosAlterados ?? ((dd: string | null, pp: number) => paginaContatosAlterados(env, dd, pp)))(d, p)
      : deps.paginaContatos ?? ((d: string | null, p: number, o?: boolean) => paginaContatos(env, d, p, o));
    e.espelho ??= { negociacoes: 0, contatos: 0, concluidoEm: null };
    e.contatos ??= { desde: null, pagina: 1, noLimite: [], lidos: 0, concluidos: false };
    let lidas = 0;
    while (e.indice < e.funis.length && relogio() < prazo) {
      const funil = e.funis[e.indice];
      let pagina: Json[];
      try {
        pagina = await lerPagina(`pipeline_id:${funil}`, e.desde, e.pagina);
      } catch (erro) {
        // O RD recusou o filtro por data de alteração: esta passada vira completa (nunca trava a contagem).
        if (incremental && erro instanceof Error && /^RD_HTTP_(400|422)$/.test(erro.message)) {
          // Vencida e sem completa anterior: a próxima rodada já começa uma varredura completa.
          await salvar(db, { ...e, concluidaEm: new Date(0).toISOString(), ultimaCompletaEm: null });
          return { executada: false, motivo: "incremental_recusado" };
        }
        throw erro;
      }
      const contagem = incremental ? null : e.parcial[funil] ?? (e.parcial[funil] = vazia());
      const vistas = new Set(e.noLimite);
      const novas: Json[] = [];
      for (const deal of pagina) {
        const id = stringValue(deal.id);
        if (id && vistas.has(id)) continue;
        if (id) vistas.add(id);
        if (contagem) contar(contagem, deal);
        novas.push(deal);
        lidas++;
      }
      // Espelho: a mesma leitura grava a negociação (nenhuma consulta a mais ao RD).
      await gravarNegociacoes(db, novas, e.iniciadaEm);
      e.espelho.negociacoes += novas.length;
      if (pagina.length < TAMANHO_PAGINA_RD) {
        e.indice++; e.desde = incremental ? e.alteradasDesde ?? null : null; e.pagina = 1; e.noLimite = [];
      } else {
        const ultima = dataRdql(pagina[pagina.length - 1][campoData]);
        if (ultima && ultima !== e.desde) { e.desde = ultima; e.pagina = 1; } else e.pagina++;
        e.noLimite = [...vistas].filter((id) => pagina.some((d) => stringValue(d.id) === id && dataRdql(d[campoData]) === e!.desde));
      }
      await salvar(db, e);
    }
    if (e.indice >= e.funis.length && (incremental || Object.keys(e.parcial).length)) {
      // Contagem pronta assim que as negociações acabam; os contatos vêm em seguida.
      // Incremental: a contagem sai do espelho (no banco), não da releitura de todos os funis.
      const porFunil = incremental ? await (deps.contagensEspelho ?? (() => contagensDoEspelho(db)))() : e.parcial;
      e.resultado = { atualizadoEm: new Date(relogio()).toISOString(), porFunil, nomes: e.nomes };
      e.parcial = {};
      await salvar(db, e);
    }
    // Contatos do RD (para reconhecer cadastros da mesma pessoa), na mesma ordem por data.
    const ct = e.contatos;
    while (e.indice >= e.funis.length && !ct.concluidos && relogio() < prazo) {
      let pagina: Json[];
      try {
        pagina = await lerContatos(ct.semFiltroData ? null : ct.desde, ct.pagina, !ct.semOrdem);
      } catch (erro) {
        const recusado = erro instanceof Error && /^RD_HTTP_(400|422)$/.test(erro.message);
        // Incremental recusado: os contatos alterados ficam para a próxima varredura completa.
        if (recusado && incremental) { ct.concluidos = true; ct.incompleta = true; break; }
        // O RD recusou o filtro por data: segue pelo número da página; recusou a ordenação: lê sem ela.
        // Se nada for aceito, os contatos ficam de fora desta varredura, mas a contagem e as negociações nunca travam.
        if (recusado && !ct.semFiltroData && ct.desde) { ct.semFiltroData = true; ct.desde = null; ct.pagina = 1; ct.noLimite = []; continue; }
        if (recusado && !ct.semOrdem) { ct.semOrdem = true; ct.semFiltroData = true; ct.desde = null; ct.pagina = 1; ct.noLimite = []; continue; }
        if (recusado) { ct.concluidos = true; ct.incompleta = true; break; }
        throw erro;
      }
      const vistos = new Set(ct.noLimite);
      const novos = pagina.filter((c) => { const id = stringValue(c.id); if (!id || vistos.has(id)) return false; vistos.add(id); return true; });
      await gravarContatos(db, novos, e.iniciadaEm);
      ct.lidos += novos.length;
      e.espelho.contatos += novos.length;
      if (pagina.length < TAMANHO_PAGINA_RD) {
        ct.concluidos = true;
      } else if (ct.semFiltroData) {
        // Sem filtro por data o RD só deixa navegar 10 mil registros.
        if (ct.pagina >= 100) { ct.concluidos = true; ct.incompleta = true; } else ct.pagina++;
      } else {
        const ultima = dataRdql(pagina[pagina.length - 1][campoData]);
        if (ultima && ultima !== ct.desde) { ct.desde = ultima; ct.pagina = 1; } else ct.pagina++;
        ct.noLimite = [...vistos].filter((id) => pagina.some((c) => stringValue(c.id) === id && dataRdql(c[campoData]) === ct.desde));
      }
      await salvar(db, e);
    }
    if (e.indice >= e.funis.length && ct.concluidos) {
      e.concluidaEm = new Date(relogio()).toISOString();
      if (incremental) {
        // Nada mudou no RD: o espelho continua o mesmo e a resolução de origem não roda de novo.
        if (e.espelho.negociacoes + e.espelho.contatos > 0) e.espelho.concluidoEm = e.concluidaEm;
        e.espelho.erro = ct.incompleta ? "O RD não aceitou o filtro por data de alteração nos contatos: os contatos alterados entram na próxima varredura completa." : null;
      } else {
        // Varredura completa: o que não foi visto não existe mais no RD. Contatos só com a leitura inteira.
        await limparEspelho(db, e.iniciadaEm, { contatos: !ct.incompleta });
        e.ultimaCompletaEm = e.iniciadaEm;
        e.espelho.concluidoEm = e.concluidaEm;
        e.espelho.erro = ct.incompleta ? "O RD não permitiu ler todos os contatos nesta varredura (filtro por data recusado): outros cadastros da mesma pessoa podem ficar de fora até a próxima." : null;
      }
      await salvar(db, e);
    }
    return { executada: true, modo: e.modo ?? "completa", lidas, contatos: ct.lidos, concluida: Boolean(e.concluidaEm), funil: Math.min(e.indice + 1, e.funis.length), funis: e.funis.length };
  } finally {
    const { error: erroLiberar } = await db.rpc("integracao_liberar_trava", { p_nome: "crm_contagens" });
    if (erroLiberar) throw new Error("CONTAGENS_TRAVA_LIBERACAO_FALHOU");
  }
}

/** Contagens prontas para a tela: nomes de etapa (do catálogo) e de responsável. */
export function contagensParaTela(e: EstadoContagens | null, funis: { id: string; etapas?: { id: string; nome: string }[] }[]) {
  const r = e?.resultado;
  if (!r) return { atualizadoEm: null, emAndamento: Boolean(e && !e.concluidaEm), porFunil: {} as Record<string, Json> };
  const porFunil: Record<string, Json> = {};
  for (const f of funis) {
    const c = r.porFunil[f.id];
    if (!c) continue;
    const nomeEtapa = new Map((f.etapas ?? []).map((x) => [x.id, x.nome]));
    const lista = (m: Record<string, number>, nome: (k: string) => string) => Object.entries(m)
      .map(([chave, negociacoes]) => ({ chave, nome: nome(chave), negociacoes })).sort((a, b) => b.negociacoes - a.negociacoes);
    porFunil[f.id] = {
      total: c.total,
      status: c.status,
      etapas: lista(c.etapas, (k) => nomeEtapa.get(k) ?? (k === "sem_etapa" ? "Sem etapa" : "Etapa removida do funil")),
      responsaveis: lista(c.responsaveis, (k) => r.nomes[k] ?? (k === "sem_responsavel" ? "Sem responsável" : "Usuário removido do RD")),
      meses: Object.entries(c.meses).map(([mes, negociacoes]) => ({ mes, negociacoes })).sort((a, b) => a.mes.localeCompare(b.mes)),
    };
  }
  return { atualizadoEm: r.atualizadoEm, emAndamento: Boolean(e && !e.concluidaEm), porFunil };
}
