import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, Info, Search, SlidersHorizontal } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { ETAPAS, ROTULO_RESPONSAVEL, bloqueios, contextoDe, situacao, type AcaoJornada, type Responsavel } from "./jornada";
import type { CartaoCliente, EstagioCentral, VisaoGeralResponse } from "./types";

type Ordem = "urgencia" | "nomeAsc" | "nomeDesc";
type FiltroQuem = "todos" | Responsavel;
type FiltroParcelas = "ate6" | "todas" | "elegiveis" | "7mais" | `${number}`;

export function filtrarPorParcelasFaltantes(cliente: Pick<CartaoCliente, "parcelasFaltantes">, filtro: FiltroParcelas) {
  const faltam = cliente.parcelasFaltantes;
  if (!Number.isInteger(faltam) || faltam < 0) return filtro === "todas";
  if (filtro === "todas") return true;
  if (filtro === "ate6") return faltam <= 6;
  if (filtro === "elegiveis") return faltam === 0;
  if (filtro === "7mais") return faltam >= 7;
  return faltam === Number(filtro);
}


/**
 * Jornada V46 em quadro (estilo funil de CRM): as 5 etapas lado a lado, cada
 * cartão com a situação da cliente, quem precisa agir e a próxima ação.
 * Filas reais de `/api/admin/central/visao-geral`; aqui só há filtro e ordem.
 */
export function JornadaBoard({ dados, etapa, selecionadoId, onAbrirCliente, onAcao }: {
  dados: VisaoGeralResponse;
  /** Etapa em destaque (ex.: vinda de um link da Visão geral). */
  etapa: EstagioCentral | null;
  selecionadoId: string | null;
  onAbrirCliente: (clienteId: string, estagio: EstagioCentral) => void;
  onAcao: (cliente: CartaoCliente, etapa: EstagioCentral, acao: AcaoJornada) => void;
}) {
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<Ordem>("urgencia");
  const [quem, setQuem] = useState<FiltroQuem>("todos");
  const [filtroParcelas, setFiltroParcelas] = useState<FiltroParcelas>("ate6");
  const [menuParcelasAberto, setMenuParcelasAberto] = useState(false);
  const menuParcelasRef = useRef<HTMLDivElement>(null);
  const botaoParcelasRef = useRef<HTMLButtonElement>(null);
  const hoje = dados.hoje;
  const ctx = useMemo(() => contextoDe(dados), [dados]);
  const alertas = useMemo(() => bloqueios(dados), [dados]);
  const colunasRef = useRef<Partial<Record<EstagioCentral, HTMLElement | null>>>({});

  // Link com ?etapa= leva a coluna para a vista.
  useEffect(() => {
    if (etapa) colunasRef.current[etapa]?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [etapa]);

  // Fecha o menu compacto ao clicar fora; não interfere nas outras etapas.
  useEffect(() => {
    if (!menuParcelasAberto) return;
    const fechar = (event: PointerEvent) => {
      if (event.target instanceof Node && !menuParcelasRef.current?.contains(event.target)) setMenuParcelasAberto(false);
    };
    document.addEventListener("pointerdown", fechar);
    return () => document.removeEventListener("pointerdown", fechar);
  }, [menuParcelasAberto]);

  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const contagensParcelas = useMemo(() => {
    const fila = dados.filas.preEligibility;
    return {
      todas: fila.length,
      ate6: fila.filter((c) => filtrarPorParcelasFaltantes(c, "ate6")).length,
      elegiveis: fila.filter((c) => filtrarPorParcelasFaltantes(c, "elegiveis")).length,
      mais7: fila.filter((c) => filtrarPorParcelasFaltantes(c, "7mais")).length,
      exatas: Array.from({ length: 6 }, (_, i) => fila.filter((c) => filtrarPorParcelasFaltantes(c, `${i + 1}`)).length),
    };
  }, [dados.filas.preEligibility]);
  const opcoesParcelas = useMemo((): Array<{ id: FiltroParcelas; label: string; total: number }> => [
    { id: "ate6", label: "Até 6 parcelas", total: contagensParcelas.ate6 },
    { id: "elegiveis", label: "Já elegíveis", total: contagensParcelas.elegiveis },
    ...contagensParcelas.exatas.map((total, i) => ({ id: String(i + 1) as FiltroParcelas, label: i === 0 ? "Falta 1 parcela" : `Faltam ${i + 1} parcelas`, total })),
    { id: "7mais", label: "7 ou mais", total: contagensParcelas.mais7 },
    { id: "todas", label: "Todas", total: contagensParcelas.todas },
  ], [contagensParcelas]);
  const filtroAtual = opcoesParcelas.find((opcao) => opcao.id === filtroParcelas)?.label ?? "Até 6 parcelas";

  const colunas = useMemo(() => ETAPAS.map((e) => {
    const todos = dados.filas[e.id]
      .filter((c) => e.id !== "preEligibility" || filtrarPorParcelasFaltantes(c, filtroParcelas))
      .filter((c) => !termo || `${c.nome} ${c.cpf ?? ""} ${(c.cpf ?? "").replace(/\D/g, "")} ${c.procedimento ?? ""}`.toLocaleLowerCase("pt-BR").includes(termo))
      .map((c) => ({ c, s: situacao(c, e.id, hoje, ctx) }));
    const itens = todos.filter((x) => quem === "todos" || x.s.responsavel === quem);
    if (ordem === "nomeAsc") itens.sort((a, b) => a.c.nome.localeCompare(b.c.nome, "pt-BR"));
    else if (ordem === "nomeDesc") itens.sort((a, b) => b.c.nome.localeCompare(a.c.nome, "pt-BR"));
    else itens.sort((a, b) => e.id === "preEligibility"
      ? a.c.parcelasFaltantes - b.c.parcelasFaltantes || a.c.nome.localeCompare(b.c.nome, "pt-BR")
      : a.s.urgencia - b.s.urgencia || a.c.nome.localeCompare(b.c.nome, "pt-BR"));
    const por = { equipe: 0, cliente: 0, sistema: 0 };
    for (const x of todos) por[x.s.responsavel]++;
    return { etapa: e, total: todos.length, por, itens };
  }), [dados, termo, quem, ordem, hoje, ctx, filtroParcelas]);

  const totais = useMemo(() => {
    const t = { todos: 0, equipe: 0, cliente: 0, sistema: 0 };
    for (const col of ETAPAS) for (const c of dados.filas[col.id]) { t.todos++; t[situacao(c, col.id, hoje, ctx).responsavel]++; }
    return t;
  }, [dados, hoje, ctx]);

  return <div className="ag-jornada">
    {alertas.map((a) => <div key={a.id} className="ag-alerta" role="alert">
      <AlertTriangle size={16} aria-hidden="true" />
      <span>{a.texto}</span>
      <button type="button" className="ag-btn is-pequeno" onClick={() => {
        const alvo = a.id === "termos" ? dados.filas.financialReview[0] : dados.filas.financialRelease[0];
        if (alvo) onAcao(alvo, a.id === "termos" ? "financialReview" : "financialRelease", a.id === "termos" ? "abrirDatasTermos" : "abrirDatasCirurgia");
      }}>{a.id === "termos" ? "Abrir datas de termos" : "Abrir datas cirúrgicas"}</button>
    </div>)}

    <div className="ag-toolbar ag-quadro-toolbar">
      <div className="ag-segmentos" role="group" aria-label="Filtrar por quem precisa agir">
        {([["todos", "Todas"], ["equipe", "Com a equipe"], ["cliente", "Com a cliente"], ["sistema", "Automático"]] as [FiltroQuem, string][]).map(([id, rotulo]) =>
          <button key={id} type="button" className="ag-segmento" aria-pressed={quem === id} onClick={() => setQuem(id)}>
            {id !== "todos" && <i className={`ag-ponto is-${id}`} aria-hidden="true" />}{rotulo}<span>{totais[id]}</span>
          </button>)}
      </div>
      <div className="ag-toolbar-direita">
        <label className="ag-busca"><Search size={14} aria-hidden="true" /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome ou CPF" aria-label="Buscar cliente na jornada" /></label>
        <select className="ag-select" value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)} aria-label="Ordenar cartões">
          <option value="urgencia">Mais urgentes primeiro</option>
          <option value="nomeAsc">Nome A–Z</option>
          <option value="nomeDesc">Nome Z–A</option>
        </select>
      </div>
    </div>

    <div className="ag-quadro-wrap">
      <div className="ag-quadro">
        {colunas.map(({ etapa: e, total, por, itens }) => {
          const acoes = itens.filter((x) => x.s.responsavel === "equipe");
          const espera = itens.filter((x) => x.s.responsavel !== "equipe");
          return <section key={e.id} ref={(el) => { colunasRef.current[e.id] = el; }}
            className={`ag-coluna${etapa === e.id ? " is-destaque" : ""}${e.id === "preEligibility" ? " is-parcelas" : ""}`} aria-labelledby={`ag-col-${e.id}`}>
            <header className="ag-coluna-head">
              <div className="ag-coluna-titulo">
                <span className="ag-coluna-num" aria-hidden="true">{e.numero}</span>
                <h2 id={`ag-col-${e.id}`} className="ag-h3">{e.titulo}</h2>
                <span className="ag-coluna-info" tabIndex={0} role="img" title={`${e.resumo}\n\n${e.saida}`} aria-label={`Sobre esta etapa: ${e.resumo} ${e.saida}`}><Info size={14} aria-hidden="true" /></span>
              </div>
              <div className="ag-coluna-numeros">
                <b>{total}</b><span>{total === 1 ? "cliente" : "clientes"}</span>
              </div>
              <div className="ag-coluna-barra" role="img" aria-label={`${por.equipe} com a equipe, ${por.cliente} com a cliente, ${por.sistema} automático`}>
                {total > 0 && (["equipe", "cliente", "sistema"] as Responsavel[]).map((r) => por[r] > 0 && <span key={r} className={`is-${r}`} style={{ flexGrow: por[r] }} />)}
              </div>
              {e.id === "preEligibility" && <div className="ag-parcelas-controle" ref={menuParcelasRef} onKeyDown={(event) => {
                if (event.key === "Escape" && menuParcelasAberto) {
                  event.preventDefault(); event.stopPropagation();
                  setMenuParcelasAberto(false);
                  botaoParcelasRef.current?.focus();
                }
              }}>
                <button type="button" ref={botaoParcelasRef} className="ag-parcelas-botao"
                  aria-label={`Filtrar Pagando parcelas: ${filtroAtual}`}
                  aria-expanded={menuParcelasAberto} aria-controls="ag-parcelas-opcoes"
                  onClick={() => setMenuParcelasAberto((aberto) => !aberto)}>
                  <SlidersHorizontal size={12} aria-hidden="true" />
                  <span>{filtroAtual}</span>
                  <ChevronDown size={12} aria-hidden="true" />
                </button>
                <AnimatePresence initial={false}>
                  {menuParcelasAberto && <motion.div id="ag-parcelas-opcoes" className="ag-parcelas-menu"
                    role="group" aria-label="Filtrar por quantidade de parcelas faltantes"
                    initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.12 }}>
                    {opcoesParcelas.map((opcao) => <button key={opcao.id} type="button" className="ag-parcelas-opcao"
                      aria-pressed={filtroParcelas === opcao.id}
                      onClick={() => {
                        setFiltroParcelas(opcao.id); setMenuParcelasAberto(false);
                        botaoParcelasRef.current?.focus();
                      }}>
                      <span>{opcao.label}</span><small>{opcao.total}</small>
                    </button>)}
                  </motion.div>}
                </AnimatePresence>
              </div>}
            </header>

            {itens.length === 0 && <div className="ag-coluna-vazia">{termo || quem !== "todos" || (e.id === "preEligibility" && filtroParcelas !== "todas") ? "Nenhuma cliente neste filtro." : "Nenhuma cliente nesta etapa."}</div>}

            {acoes.length > 0 && <div className="ag-grupo">
              <h3 className="ag-grupo-titulo">Ação da equipe<span>{acoes.length}</span></h3>
              {acoes.map(({ c, s }) => <article key={c.id} className={`ag-cartao${s.atrasado ? " is-late" : ""}${selecionadoId === c.id ? " is-selected" : ""}`}>
                <button type="button" className="ag-cartao-main" onClick={() => onAbrirCliente(c.id, e.id)} aria-label={`Abrir ${c.nome}: ${s.texto}`}>
                  <strong className="ag-cartao-nome">{c.nome}</strong>
                  <span className="ag-cartao-sit">{s.texto}</span>
                  {s.prazo && <small className={`ag-cartao-prazo${s.atrasado ? " is-late" : ""}`}>{s.prazo}</small>}
                </button>
                {s.acao && <button type="button" className={`ag-btn is-pequeno ag-cartao-acao${s.atrasado ? " is-primario" : ""}`} onClick={() => onAcao(c, e.id, s.acao!.id)}>{s.acao.rotulo}</button>}
              </article>)}
            </div>}

            {espera.length > 0 && <div className="ag-grupo is-espera">
              <h3 className="ag-grupo-titulo">Aguardando<span>{espera.length}</span></h3>
              <ul className="ag-lista">
                {espera.map(({ c, s }) => <li key={c.id} className={selecionadoId === c.id ? "is-selected" : undefined}>
                  <button type="button" className="ag-lista-main" onClick={() => onAbrirCliente(c.id, e.id)} aria-label={`Abrir ${c.nome}: ${s.texto}. ${ROTULO_RESPONSAVEL[s.responsavel]}.`}>
                    <span className="ag-lista-nome"><i className={`ag-ponto is-${s.responsavel}`} title={ROTULO_RESPONSAVEL[s.responsavel]} aria-hidden="true" /><strong>{c.nome}</strong></span>
                    <span className="ag-lista-sit">{s.texto}{s.prazo ? ` · ${s.prazo}` : ""}</span>
                  </button>
                  {s.acao && <button type="button" className="ag-lista-acao" onClick={() => onAcao(c, e.id, s.acao!.id)}>{s.acao.rotulo}</button>}
                </li>)}
              </ul>
            </div>}
          </section>;
        })}
      </div>
    </div>
  </div>;
}
