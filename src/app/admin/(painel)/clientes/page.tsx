"use client";

// Deploy guard: mantém o funil CRM alinhado ao HEAD atual da main.

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { toast } from "sonner";
import { useTheme } from "@/components/ui/ThemeProvider";
import { ClienteDrawer, type AbaDrawer } from "@/components/admin/cliente-drawer/ClienteDrawer";
import { formatarCpf } from "@/lib/cpf";
import { formatarMoeda } from "@/lib/utils";
import { fetchInstant, getInstantCache, refreshInstant } from "@/lib/instantCache";
import type { Cliente, NovaVenda, StatusContratoCliente } from "@/types/database";
import styles from "@/components/admin/lista/AdminLista.module.css";
import { PainelOperacaoIntegracao } from "@/features/admin/PainelOperacaoIntegracao";
import { CrmOperacao } from "@/features/admin/IntegracoesOperacao";
import { useAcessoTotalAdmin } from "@/lib/adminAccess";

/**
 * Clientes — padrão visual aprovado (referência k338) sobre os dados reais da
 * main: funil de cadastro (novas vendas do CRM → aguardando parcelas →
 * cadastradas → canceladas), filtros de banco/status/período e o drawer único
 * da cliente (Processo/Perfil/Financeiro/Jornada).
 */

type Funil = "aguardando" | "cadastradas" | "canceladas";
type ViewMode = "list" | "grid";
type SortMode = "fechamento_asc" | "fechamento_desc" | "recent" | "old" | "az" | "za";
type PeriodMode = "all" | "today" | "7" | "30";
type TotaisClientes = { aguardandoCadastroFinanceiro: number; cadastradas: number; canceladas: number };

const TAB_LABEL: Record<Funil, string> = { aguardando: "Aguardando cadastro", cadastradas: "Cadastradas", canceladas: "Canceladas" };
const TABS: Funil[] = ["aguardando", "cadastradas", "canceladas"];
const STATUS_LABEL: Record<StatusContratoCliente, string> = { ativo: "Ativa", suspenso: "Suspensa", negativado: "Negativada", cancelado: "Cancelada" };

const Svg = ({ d, fill }: { d: string; fill?: boolean }) => <svg viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke={fill ? undefined : "currentColor"} strokeWidth="1.7" aria-hidden="true"><path d={d} /></svg>;
const ICON = {
  search: "M10.8 4.4a6.4 6.4 0 1 0 0 12.8 6.4 6.4 0 0 0 0-12.8ZM16 16l4 4",
  bank: "M3.5 9h17M5 9v9M9 9v9M15 9v9M19 9v9M3 18h18M12 3.5 4 7h16z",
  filter: "M4 6h16l-6 7v5l-4 2v-7z",
  calendar: "M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM8 3.5v4M16 3.5v4M4 9.5h16",
  chevron: "m7 9 5 5 5-5",
  clear: "M5 8a8 8 0 1 1-1 6M5 8V3M5 8h5",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  novas: "M12 5v14M5 12h14",
  aguardando: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17ZM12 7v5l3 2",
  cadastradas: "M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm8.2-.2a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8ZM2.8 19v-1.8c0-2.8 2.2-5 5-5h.4c2.8 0 5 2.2 5 5V19zM13.5 13c.7-.5 1.6-.8 2.6-.8h.3c2.7 0 4.8 2.1 4.8 4.8V19h-6.1v-1.8c0-1.7-.6-3.1-1.6-4.2Z",
  canceladas: "m6 6 12 12M18 6 6 18",
  plus: "M12 5v14M5 12h14",
  empty: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17ZM8.5 10.5h.01M15.5 10.5h.01M8.5 16c1.8-1.7 5.2-1.7 7 0",
};

function iniciais(nome: string | null | undefined) {
  const partes = String(nome ?? "").trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "—";
  const ultima = partes.length > 1 ? partes[partes.length - 1]?.[0] ?? "" : partes[0]?.[1] ?? "";
  return `${partes[0]?.[0] ?? ""}${ultima}`.toUpperCase();
}
function statusClass(status: StatusContratoCliente | undefined) {
  if (status === "cancelado") return styles.statusCancelled;
  if (status === "negativado") return styles.statusNegativada;
  if (status === "suspenso") return styles.statusSuspensa;
  return "";
}
/** Região e modalidade para leitura rápida; edição acontece só no Perfil. */
function detalheGeografico(v: {cidade_origem?: string | null; uf_origem?: string | null; modalidade_venda?: string | null; tipo_venda?: string | null}) {
  const cidade = String(v.cidade_origem || "").trim();
  const uf = String(v.uf_origem || "").trim().toUpperCase();
  const lugar = cidade && uf ? `${cidade}/${uf}` : "";
  const modo = String(v.modalidade_venda || v.tipo_venda || "").trim().toLowerCase();
  const tipo = modo === "online" ? "Online" : modo === "presencial" ? "Presencial" : "";
  const info = [lugar,tipo].filter(Boolean);
  return info.length ? " · " + info.join(" · ") : "";
}
function tempo(v: string | null | undefined) { const t = v ? new Date(v).getTime() : 0; return Number.isFinite(t) ? t : 0; }
function exibirFechamento(data: string | null | undefined) { const t = tempo(data); return t ? new Date(t).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "Não informada"; }
const TAMANHO_PAGINA_CRM = 100;
/** Início do período (horário local) para o filtro no servidor; "all" = sem filtro. */
function periodoDesde(periodo: PeriodMode): string | null {
  if (periodo === "all") return null;
  const agora = new Date();
  const inicio = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  if (periodo !== "today") inicio.setDate(inicio.getDate() - Number(periodo));
  return inicio.toISOString();
}

function noPeriodo(criadoEm: string | null | undefined, periodo: PeriodMode) {
  if (periodo === "all") return true;
  if (!criadoEm) return false;
  const criado = new Date(criadoEm);
  if (Number.isNaN(criado.getTime())) return false;
  const agora = new Date();
  const dias = Math.floor((new Date(agora.getFullYear(), agora.getMonth(), agora.getDate()).getTime() - new Date(criado.getFullYear(), criado.getMonth(), criado.getDate()).getTime()) / 86_400_000);
  return periodo === "today" ? dias === 0 : dias >= 0 && dias <= Number(periodo);
}
function ordenar<T>(lista: T[], modo: SortMode, nome: (x: T) => string, criado: (x: T) => string | null | undefined, fechado: (x: T) => string | null | undefined, chave?: (x: T) => string) {
  return [...lista].sort((a, b) => {
    if (modo === "fechamento_asc" || modo === "fechamento_desc") {
      const da = tempo(fechado(a)), db = tempo(fechado(b));
      // Registros sem data de fechamento comprovada ficam por último.
      if (!da) return db ? 1 : (chave ? chave(a).localeCompare(chave(b)) : nome(a).localeCompare(nome(b), "pt-BR"));
      if (!db) return -1;
      const diff = modo === "fechamento_asc" ? da - db : db - da;
      return diff || (chave ? chave(a).localeCompare(chave(b)) : nome(a).localeCompare(nome(b), "pt-BR"));
    }
    if (modo === "recent") return tempo(criado(b)) - tempo(criado(a));
    if (modo === "old") return tempo(criado(a)) - tempo(criado(b));
    const cmp = nome(a).localeCompare(nome(b), "pt-BR", { sensitivity: "base" });
    return modo === "az" ? cmp : -cmp;
  });
}

/** Perfil existe, mas o financeiro só é considerado criado quando há parcelas reais persistidas. */
export function clienteAguardandoCadastroFinanceiro(cliente: Pick<Cliente, "ativo" | "status_contrato" | "parcelas_total">) {
  return cliente.ativo !== false
    && cliente.status_contrato !== "cancelado"
    && Number(cliente.parcelas_total ?? 0) === 0;
}

export function clienteComCadastroCompleto(cliente: Pick<Cliente, "ativo" | "status_contrato" | "parcelas_total">) {
  return cliente.ativo !== false
    && cliente.status_contrato !== "cancelado"
    && Number(cliente.parcelas_total ?? 0) > 0;
}

export default function ClientesPage() {
  // Operação de integração (RD / Conta Azul): somente o cargo Administrativo.
  const acessoTotal = useAcessoTotalAdmin();
  const { theme } = useTheme();
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [novasVendas, setNovasVendas] = useState<NovaVenda[]>([]);
  const [totaisClientes, setTotaisClientes] = useState<TotaisClientes | null>(null);
  const [totalNovasVendas, setTotalNovasVendas] = useState<number | null>(null);
  // Aguardando cadastro: paginada no servidor (dezenas de milhares de vendas do RD).
  const [paginaCrm, setPaginaCrm] = useState(1);
  const [buscaServidor, setBuscaServidor] = useState("");
  const [totalCrmGeral, setTotalCrmGeral] = useState<number | null>(null);
  const carregarSeq = useRef(0);
  const [carregando, setCarregando] = useState(true);
  const [funil, setFunil] = useState<Funil>("cadastradas");
  const [busca, setBusca] = useState("");
  const [banco, setBanco] = useState("all");
  const [status, setStatus] = useState<StatusContratoCliente | "all">("all");
  const [periodo, setPeriodo] = useState<PeriodMode>("all");
  const [ordenacao, setOrdenacao] = useState<SortMode>("fechamento_asc");
  const [view, setView] = useState<ViewMode>("list");
  const [menuId, setMenuId] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<{ id: string | null; cliente: Cliente | null; venda: NovaVenda | null; aba: AbaDrawer } | null>(null);

  async function carregar(force = false) {
    const seq = ++carregarSeq.current;
    const clientesUrl = "/api/admin/clientes";
    const desde = periodoDesde(periodo);
    const filtroAtivo = Boolean(buscaServidor || desde);
    const crmUrl = `/api/admin/novas-vendas?${new URLSearchParams({ pagina: String(paginaCrm), tamanho: String(TAMANHO_PAGINA_CRM), ordem: ordenacao, ...(buscaServidor ? { busca: buscaServidor } : {}), ...(desde ? { desde } : {}) })}`;
    // A lista do RD já está persistida no nosso banco. Mostra o último snapshot
    // instantaneamente ao entrar/atualizar a página e revalida em paralelo.
    const cachedClientes = getInstantCache<{ clientes?: Cliente[]; totais?: TotaisClientes }>(clientesUrl, 24 * 60 * 60 * 1000);
    const cachedCrm = getInstantCache<{ vendas?: NovaVenda[]; total?: number }>(crmUrl, 24 * 60 * 60 * 1000);
    if (cachedClientes) {
      setClientes(cachedClientes.clientes ?? []);
      if (cachedClientes.totais) setTotaisClientes(cachedClientes.totais);
    }
    if (cachedCrm) {
      setNovasVendas(cachedCrm.vendas ?? []);
      if (typeof cachedCrm.total === "number") { setTotalNovasVendas(cachedCrm.total); if (!filtroAtivo) setTotalCrmGeral(cachedCrm.total); }
    }
    if (!cachedClientes && !cachedCrm) setCarregando(true);
    else setCarregando(false);

    const carregarClientes = force || cachedClientes
      ? refreshInstant<{ clientes?: Cliente[]; totais?: TotaisClientes }>(clientesUrl)
      : fetchInstant<{ clientes?: Cliente[]; totais?: TotaisClientes }>(clientesUrl);
    const carregarCrm = force || cachedCrm
      ? refreshInstant<{ vendas?: NovaVenda[]; total?: number }>(crmUrl)
      : fetchInstant<{ vendas?: NovaVenda[]; total?: number }>(crmUrl);

    const [resultadoClientes, resultadoCrm] = await Promise.allSettled([carregarClientes, carregarCrm]);
    if (seq !== carregarSeq.current) return;
    if (resultadoClientes.status === "fulfilled") {
      setClientes(resultadoClientes.value.clientes ?? []);
      setTotaisClientes(resultadoClientes.value.totais ?? null);
    } else if (!cachedClientes) toast.error(resultadoClientes.reason instanceof Error ? resultadoClientes.reason.message : "Falha ao carregar clientes.");

    if (resultadoCrm.status === "fulfilled") {
      setNovasVendas(resultadoCrm.value.vendas ?? []);
      const totalCrm = typeof resultadoCrm.value.total === "number" ? resultadoCrm.value.total : null;
      setTotalNovasVendas(totalCrm);
      if (!filtroAtivo && totalCrm != null) setTotalCrmGeral(totalCrm);
    } else if (!cachedCrm) toast.error(resultadoCrm.reason instanceof Error ? resultadoCrm.reason.message : "Falha ao carregar vendas do RD.");
    // Se o RD/API estiver momentaneamente lento, mantém o snapshot já exibido.
    setCarregando(false);
  }
  useEffect(() => {
    const termoInicial = new URLSearchParams(window.location.search).get("busca")?.trim();
    if (termoInicial) setBusca(termoInicial);
  }, []);

  // Busca no servidor depois de uma pausa na digitação; filtro novo volta para a página 1.
  useEffect(() => { const t = window.setTimeout(() => setBuscaServidor(busca.trim()), 400); return () => window.clearTimeout(t); }, [busca]);
  useEffect(() => { setPaginaCrm(1); }, [buscaServidor, periodo, ordenacao]);
  useEffect(() => { void carregar(); const intervalo = window.setInterval(() => void carregar(true), 30000); return () => { window.clearInterval(intervalo); carregarSeq.current++; }; }, [paginaCrm, buscaServidor, periodo, ordenacao]);

  useEffect(() => {
    if (!menuId) return;
    const fechar = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest("[data-client-row-menu]")) setMenuId(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuId(null); };
    document.addEventListener("pointerdown", fechar);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", fechar); document.removeEventListener("keydown", esc); };
  }, [menuId]);

  const novas = useMemo(() => novasVendas.filter((v) => !v.cliente_id && v.status === "aguardando_cadastro"), [novasVendas]);
  // Perfis arquivados por "Excluir perfil" ficam preservados no banco para
  // auditoria, mas não pertencem mais à área operacional de Clientes.
  const clientesVisiveis = useMemo(() => clientes.filter((c) => c.ativo !== false), [clientes]);
  // O funil "Aguardando cadastro" reúne as duas fases anteriores ao cadastro completo:
  // 1) venda recebida do CRM ainda sem perfil; 2) perfil já criado, mas ainda sem parcelas.
  const aguardandoCadastro = useMemo(() => clientesVisiveis.filter(clienteAguardandoCadastroFinanceiro), [clientesVisiveis]);
  const cadastradas = useMemo(() => clientesVisiveis.filter(clienteComCadastroCompleto), [clientesVisiveis]);
  const canceladas = useMemo(() => clientesVisiveis.filter((c) => c.status_contrato === "cancelado"), [clientesVisiveis]);
  const ehAguardando = funil === "aguardando";

  const baseClientes = funil === "aguardando" ? aguardandoCadastro : funil === "canceladas" ? canceladas : cadastradas;
  const bancos = useMemo(() => Array.from(new Set(baseClientes.map((c) => c.banco?.trim()).filter((b): b is string => Boolean(b)))).sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" })), [baseClientes]);
  useEffect(() => { if (banco !== "all" && !bancos.includes(banco)) setBanco("all"); }, [banco, bancos]);

  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const filtradas = useMemo(() => ordenar(baseClientes.filter((c) => {
    if (termo && ![c.nome_completo, c.cpf, c.telefone, c.consultora, c.origem_venda, c.banco].filter(Boolean).join(" ").toLocaleLowerCase("pt-BR").includes(termo)) return false;
    if (banco !== "all" && c.banco !== banco) return false;
    if (status !== "all" && (c.status_contrato ?? "ativo") !== status) return false;
    return noPeriodo(ordenacao.startsWith("fechamento_") ? c.data_fechamento_crm : c.created_at, periodo);
  }), ordenacao, (c) => c.nome_completo ?? "", (c) => c.created_at, (c) => c.data_fechamento_crm), [baseClientes, termo, banco, status, periodo, ordenacao]);
  const vendasFiltradas = useMemo(() => ordenar(novas.filter((v) => {
    if (termo && ![v.nome_completo, v.cpf, v.telefone, v.vendedora_responsavel, v.origem_venda].filter(Boolean).join(" ").toLocaleLowerCase("pt-BR").includes(termo)) return false;
    return noPeriodo(ordenacao.startsWith("fechamento_") ? v.data_venda : v.created_at, periodo);
  }), ordenacao, (v) => v.nome_completo ?? "", (v) => v.created_at, (v) => v.data_venda, (v) => v.id), [novas, termo, periodo, ordenacao]);

  // Mesma ordem para vendas recebidas do RD e perfis que aguardam financeiro.
  // Perfis com vínculo ficam na primeira página, sem reaparecer em todas as páginas CRM.
  const linhasAguardando = useMemo(() => ordenar([
    ...(paginaCrm === 1 ? filtradas.map((cliente) => ({ cliente, venda: null as NovaVenda | null })) : []),
    ...vendasFiltradas.map((venda) => ({ cliente: null as Cliente | null, venda })),
  ], ordenacao, (x) => x.cliente?.nome_completo ?? x.venda?.nome_completo ?? "",
  (x) => x.cliente?.created_at ?? x.venda?.created_at,
  (x) => x.cliente?.data_fechamento_crm ?? x.venda?.data_venda,
  (x) => x.cliente?.id ?? x.venda?.id ?? ""), [paginaCrm, filtradas, vendasFiltradas, ordenacao]);

  const counts: Record<Funil, number | null> = {
    aguardando: totalCrmGeral != null && totaisClientes ? totalCrmGeral + totaisClientes.aguardandoCadastroFinanceiro : null,
    cadastradas: totaisClientes?.cadastradas ?? null,
    canceladas: totaisClientes?.canceladas ?? null,
  };
  const countAtual = counts[funil];
  const total = ehAguardando ? linhasAguardando.length : filtradas.length;
  const paginasCrm = Math.max(1, Math.ceil((totalNovasVendas ?? 0) / TAMANHO_PAGINA_CRM));

  function limparFiltros() { setBusca(""); setBanco("all"); setStatus("all"); setPeriodo("all"); }
  function abrir(cliente: Cliente | null, aba: AbaDrawer, id: string | null = cliente?.id ?? null) { setMenuId(null); setDrawer({ id, cliente, venda: null, aba }); }
  function abrirVenda(venda: NovaVenda) { setMenuId(null); setDrawer({ id: null, cliente: null, venda, aba: "profile" }); }

  function RowMenu({ cliente }: { cliente: Cliente }) {
    const aberto = menuId === cliente.id;
    return <div className={styles.rowMenuWrap} data-client-row-menu>
      <button className={styles.rowMenuBtn} type="button" aria-label={`Ações de ${cliente.nome_completo || "cliente"}`} aria-haspopup="menu" aria-expanded={aberto} onClick={(e) => { e.stopPropagation(); setMenuId(aberto ? null : cliente.id); }}>⋮</button>
      {aberto && <div className={styles.rowMenu} role="menu">
        <button type="button" role="menuitem" onClick={(e) => { e.stopPropagation(); abrir(cliente, "profile"); }}>Abrir perfil</button>
        <button type="button" role="menuitem" onClick={(e) => { e.stopPropagation(); abrir(cliente, "finance"); }}>Financeiro</button>
        <button type="button" role="menuitem" onClick={(e) => { e.stopPropagation(); abrir(cliente, "process"); }}>Processo</button>
      </div>}
    </div>;
  }

  const Avatar = ({ nome }: { nome: string | null | undefined }) => <div className={styles.clientAvatar} aria-hidden="true">{iniciais(nome)}</div>;
  const Dash = () => <span className={styles.dash}>—</span>;

  return <div className={`${styles.page} ${theme === "dark" ? styles.dark : ""}`}>
    <section className={styles.pageHeader}>
      <div>
        <div className={styles.eyebrow}>Clientes</div>
        <div className={styles.titleRow}><h1 className={styles.pageTitle}>Clientes</h1><span className={styles.goldLine} /></div>
        <p className={styles.pageSub}>Gerencie clientes recebidas pelo CRM e acompanhe o processo de cadastro.</p>
      </div>
      <div className={styles.pageHeadRight}>
        <div className={styles.headButtons}>{acessoTotal && <PainelOperacaoIntegracao rotulo="Importações do RD" titulo="Importações do RD Station" descricao="Importar negociações e revisar possíveis duplicidades. Toda venda nova entra em Aguardando cadastro."><CrmOperacao modo="equipe" /></PainelOperacaoIntegracao>}<button className={styles.primaryBtn} type="button" onClick={() => abrir(null, "profile", null)}><Svg d={ICON.plus} />Nova cliente</button></div>
        <div className={styles.decorative}><span className={styles.decorativeLine} /><span className={styles.decorativeText}>Organização que<br />transforma.</span></div>
      </div>
    </section>

    <nav className={styles.tabs} aria-label="Categorias de clientes" role="tablist" style={{ "--tabs": TABS.length } as CSSProperties}>
      {TABS.map((t) => <button key={t} className={`${styles.tab} ${funil === t ? styles.tabActive : ""}`} type="button" role="tab" aria-selected={funil === t} onClick={() => { setFunil(t); setMenuId(null); }}>
        <span className={styles.tabIcon}><Svg d={ICON[t]} fill={t === "cadastradas"} /></span>
        <span className={styles.tabLabel}>{TAB_LABEL[t]}</span>
        <span className={styles.countPill}>{counts[t] ?? "—"}</span>
      </button>)}
    </nav>

    <section className={styles.filters} aria-label="Filtros de clientes">
      <label className={styles.field}><Svg d={ICON.search} /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome, CPF, telefone ou vendedora..." aria-label="Buscar clientes" /></label>
      {!ehAguardando && <label className={styles.selectWrap}>
        <span className={styles.leftIco}><Svg d={ICON.bank} /></span>
        <select value={banco} onChange={(e) => setBanco(e.target.value)} aria-label="Filtrar por banco">
          <option value="all">Todos os bancos</option>
          {bancos.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
        <span className={styles.chev}><Svg d={ICON.chevron} /></span>
      </label>}
      {funil === "cadastradas" && <label className={`${styles.selectWrap} ${styles.statusSelect}`}>
        <span className={styles.leftIco}><Svg d={ICON.filter} /></span>
        <select value={status} onChange={(e) => setStatus(e.target.value as StatusContratoCliente | "all")} aria-label="Filtrar por status">
          <option value="all">Todos os status</option>
          {(["ativo", "suspenso", "negativado"] as StatusContratoCliente[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
        <span className={styles.chev}><Svg d={ICON.chevron} /></span>
      </label>}
      <label className={`${styles.selectWrap} ${styles.periodSelect}`}>
        <span className={styles.leftIco}><Svg d={ICON.calendar} /></span>
        <select value={periodo} onChange={(e) => setPeriodo(e.target.value as PeriodMode)} aria-label="Filtrar por período">
          <option value="all">Qualquer período</option><option value="today">Hoje</option><option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option>
        </select>
        <span className={styles.chev}><Svg d={ICON.chevron} /></span>
      </label>
      <button className={styles.clearBtn} type="button" onClick={limparFiltros}><Svg d={ICON.clear} />Limpar filtros</button>
    </section>

    <section className={styles.listCard}>
      <header className={styles.cardHead}>
        <div>
          <div className={styles.cardTitleLine}><span className={styles.cardTitle}>{TAB_LABEL[funil]}</span><span className={styles.cardCount}>{countAtual ?? "—"} {countAtual === 1 ? "cliente" : "clientes"}</span></div>
          <div className={styles.cardSub}>{ehAguardando && totalNovasVendas != null
            ? `${total} nesta página · página ${paginaCrm} de ${paginasCrm}${buscaServidor || periodo !== "all" ? ` · ${totalNovasVendas} encontrada(s)` : ""}`
            : `${total} nesta página`}</div>
        </div>
        <div className={styles.cardTools}>
          <span className={styles.orderLabel}>Ordenar por</span>
          <label className={styles.smallSelect}>
            <select value={ordenacao} onChange={(e) => setOrdenacao(e.target.value as SortMode)} aria-label="Ordenar clientes">
              <option value="fechamento_asc">Fechamento: antigos primeiro</option><option value="fechamento_desc">Fechamento: recentes primeiro</option><option value="recent">Cadastro: mais recentes</option><option value="old">Cadastro: mais antigos</option><option value="az">Nome A-Z</option><option value="za">Nome Z-A</option>
            </select>
            <Svg d={ICON.chevron} />
          </label>
          {!ehAguardando && <div className={styles.viewButtons}>
            <button className={`${styles.viewBtn} ${view === "list" ? styles.viewBtnActive : ""}`} type="button" aria-label="Lista" aria-pressed={view === "list"} onClick={() => setView("list")}><Svg d={ICON.list} /></button>
            <button className={`${styles.viewBtn} ${view === "grid" ? styles.viewBtnActive : ""}`} type="button" aria-label="Grade" aria-pressed={view === "grid"} onClick={() => setView("grid")}><Svg d={ICON.grid} /></button>
          </div>}
        </div>
      </header>

      {carregando && clientes.length === 0 && novasVendas.length === 0 ? <div className={styles.loadingState}>Carregando clientes...</div>
        : total === 0 ? <div className={styles.emptyState}><Svg d={ICON.empty} /><strong>Nenhuma cliente encontrada.</strong><span>{ehAguardando ? "Nenhuma cliente recebida do CRM ou aguardando geração do financeiro." : "Ajuste a busca ou os filtros desta lista."}</span></div>
        : ehAguardando ? <div className={styles.tableWrap}>
            <table className={styles.table}>
              <colgroup><col className={styles.clientCol} /><col className={styles.sellerCol} /><col className={styles.campaignCol} /><col className={styles.bankCol} /><col style={{ width: 110 }} /><col className={styles.statusCol} /></colgroup>
              <thead><tr><th><span className={styles.thSort}>Cliente</span></th><th>Vendedora</th><th>Origem</th><th>Valor</th><th>Fechamento</th><th>Status</th></tr></thead>
              <tbody>
                {linhasAguardando.map(({ cliente: c, venda: v }) => c ? (
                  <tr key={`cliente-${c.id}`} style={{ cursor: "pointer" }} onClick={() => abrir(c, "profile")}>
                    <td><div className={styles.clientCell}><div className={styles.clientMeta}><div className={styles.clientName}>{c.nome_completo || "Sem nome"}</div><div className={styles.clientCpf}>{c.cpf ? formatarCpf(c.cpf) : "CPF não informado"}{detalheGeografico(c)}</div></div></div></td>
                    <td>{c.consultora || <Dash />}</td>
                    <td>{c.origem_venda || <Dash />}</td>
                    <td>{formatarMoeda(Number(c.valor_contrato ?? 0))}</td>
                    <td>{exibirFechamento(c.data_fechamento_crm)}</td>
                    <td><span className={`${styles.statusPill} ${styles.statusSuspensa}`}><span className={styles.statusDot} />Falta gerar financeiro</span></td>
                  </tr>
                ) : v ? (
                  <tr key={`crm-${v.id}`} style={{ cursor: "pointer" }} onClick={() => abrirVenda(v)}>
                    <td><div className={styles.clientCell}><div className={styles.clientMeta}><div className={styles.clientName}>{v.nome_completo || "Sem nome"}</div><div className={styles.clientCpf}>{v.cpf ? formatarCpf(v.cpf) : "CPF não informado"}{detalheGeografico(v)}</div></div></div></td>
                    <td>{v.vendedora_responsavel || <Dash />}</td>
                    <td>{v.origem_venda || <Dash />}</td>
                    <td>{formatarMoeda(Number(v.valor_contrato ?? 0))}</td>
                    <td>{exibirFechamento(v.data_venda)}</td>
                    <td><span className={styles.statusPill}><span className={styles.statusDot} />Recebida do CRM</span></td>
                  </tr>
                ) : null)}
              </tbody>
            </table>
            {paginasCrm > 1 && <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "flex-end", padding: "12px 16px" }}>
              <button className={styles.clearBtn} type="button" disabled={paginaCrm <= 1} onClick={() => setPaginaCrm(1)}>Primeira</button>
              <button className={styles.clearBtn} type="button" disabled={paginaCrm <= 1} onClick={() => setPaginaCrm((p) => Math.max(1, p - 1))}>Anterior</button>
              <span className={styles.cardSub}>Página {paginaCrm} de {paginasCrm}</span>
              <button className={styles.clearBtn} type="button" disabled={paginaCrm >= paginasCrm} onClick={() => setPaginaCrm((p) => Math.min(paginasCrm, p + 1))}>Próxima</button>
              <button className={styles.clearBtn} type="button" disabled={paginaCrm >= paginasCrm} onClick={() => setPaginaCrm(paginasCrm)}>Última</button>
            </div>}
          </div>
        : view === "list" ? <div className={styles.tableWrap}>
            <table className={styles.table}>
              <colgroup><col className={styles.clientCol} /><col className={styles.sellerCol} /><col className={styles.campaignCol} /><col className={styles.bankCol} /><col className={styles.statusCol} /><col style={{ width: 112 }} /><col className={styles.actionsCol} /></colgroup>
              <thead><tr><th><span className={styles.thSort}>Cliente</span></th><th>Vendedora</th><th>Campanha</th><th>Banco</th><th>Status</th><th>Fechamento</th><th className={styles.center}>Ações</th></tr></thead>
              <tbody>{filtradas.map((c) => <tr key={c.id} onClick={() => abrir(c, "profile")}>
                <td><div className={styles.clientCell}><div className={styles.clientMeta}><div className={styles.clientName}>{c.nome_completo || "Sem nome"}</div><div className={styles.clientCpf}>{c.cpf ? formatarCpf(c.cpf) : "CPF não informado"}{detalheGeografico(c)}</div></div></div></td>
                <td>{c.consultora || <Dash />}</td>
                <td>{c.origem_venda || <Dash />}</td>
                <td>{c.banco ? <span className={styles.bankPill}>{c.banco}</span> : <Dash />}</td>
                <td><span className={`${styles.statusPill} ${statusClass(c.status_contrato)}`}><span className={styles.statusDot} />{STATUS_LABEL[c.status_contrato ?? "ativo"]}</span></td>
                <td>{exibirFechamento(c.data_fechamento_crm)}</td>
                <td className={styles.center}><RowMenu cliente={c} /></td>
              </tr>)}</tbody>
            </table>
          </div>
        : <div className={styles.gridView}>{filtradas.map((c) => <article key={c.id} className={styles.clientCard} onClick={() => abrir(c, "profile")}>
            <RowMenu cliente={c} />
            <div className={styles.clientCardTop}><Avatar nome={c.nome_completo} /><div className={styles.clientMeta}><div className={styles.clientName}>{c.nome_completo || "Sem nome"}</div><div className={styles.clientCpf}>{c.cpf ? formatarCpf(c.cpf) : "CPF não informado"}</div></div></div>
            <div className={styles.gridDetails}>
              <div><div className={styles.gridLabel}>Banco</div><div className={styles.gridValue}>{c.banco || "—"}</div></div>
              <div><div className={styles.gridLabel}>Status</div><div className={styles.gridValue}>{STATUS_LABEL[c.status_contrato ?? "ativo"]}</div></div>
              <div><div className={styles.gridLabel}>Vendedora</div><div className={styles.gridValue}>{c.consultora || "—"}</div></div>
              <div><div className={styles.gridLabel}>Campanha</div><div className={styles.gridValue}>{c.origem_venda || "—"}</div></div>
              <div><div className={styles.gridLabel}>Fechamento</div><div className={styles.gridValue}>{exibirFechamento(c.data_fechamento_crm)}</div></div>
            </div>
          </article>)}</div>}
    </section>

    {drawer && <ClienteDrawer key={drawer.id ?? drawer.venda?.id ?? "nova"} clienteId={drawer.id} cliente={drawer.cliente} preCadastro={drawer.venda} abaInicial={drawer.aba}
      onClose={() => setDrawer(null)} onChanged={() => carregar(true)} />}
  </div>;
}
