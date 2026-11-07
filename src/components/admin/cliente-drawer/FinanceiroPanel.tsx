import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type CSSProperties, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { type Boleto, type Carne } from "@/types/database";
import type { ClienteCadastro } from "../useClienteCadastro";
import { DrawerIcon } from "./DrawerIcons";
import { PARCELA_LABEL, descreverHistorico, ehHistoricoFinanceiro, formatCurrency, formatDate, hojeSaoPaulo, statusParcela, type ParcelaStatus } from "./drawerFormat";
import styles from "./ClienteDrawer.module.css";
import { LeitorCarneModal, type LeituraCarneConcluida } from "@/features/leitor-carne/LeitorCarneModal";
import { ADMIN_PERMISSIONS, usePermissaoAdmin } from "@/lib/adminAccess";
import { ContaAzulVinculo } from "./ContaAzulVinculo";
import { resumoParcelamento, simularNovoParcelamento } from "@/lib/financeiro/resumoParcelamento";
import { QuantidadeParcelasField } from "./QuantidadeParcelasField";
import { BANCOS_PERFIL, unirOpcoesVenda } from "@/lib/opcoesVenda";

export interface FinanceiroPanelHandle { salvar: () => Promise<void>; editando: () => boolean }

type Modal =
  | { tipo: "detalhes" | "editar" | "excluir" | "rejeitar" | "confirmar" | "reabrir" | "vinculo"; b: Boleto }
  | { tipo: "excluir-carne"; carne: Carne }
  | { tipo: "ajuste" }
  | null;

const FORMAS_BAIXA: Array<[string, string]> = [["pix", "PIX"], ["cartao", "Cartão"], ["boleto", "Boleto"], ["cheque", "Cheque"], ["dinheiro", "Dinheiro"], ["transferencia", "Transferência"], ["outro", "Outro"]];

/**
 * Aba Financeiro (padrão visual da referência k338) sobre as APIs reais da
 * main: plano (`/clientes/:id/boletos`), baixa/anexo/validação/edição
 * (`/financeiro/recebiveis/*`, `/financeiro/validacoes/*`) e carnês. Toda
 * ação espera o backend e recarrega as parcelas — nada é só estado local.
 */
export const FinanceiroPanel = forwardRef<FinanceiroPanelHandle, { cad: ClienteCadastro; modo?: "completo" | "parcelas" }>(function FinanceiroPanel({ cad, modo = "completo" }, ref) {
  const completo = modo === "completo";
  const movimentoReduzido = useReducedMotion();
  const [alterarCarta,setAlterarCarta] = useState(false);
  const podeContaAzul = usePermissaoAdmin(ADMIN_PERMISSIONS.INTEGRACOES_OPERAR_FINANCEIRO);
  const hoje = hojeSaoPaulo();
  const [editandoPlano, setEditandoPlano] = useState(false);
  const [modal, setModal] = useState<Modal>(null);
  const [menu, setMenu] = useState<{ b: Boleto; left: number; top: number } | null>(null);
  const [historicoTodo, setHistoricoTodo] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [editValor, setEditValor] = useState("");
  const [editVenc, setEditVenc] = useState("");
  const [editStatus, setEditStatus] = useState<"pending" | "suspended">("pending");
  const anexoRef = useRef<HTMLInputElement>(null);
  const [anexoAlvo, setAnexoAlvo] = useState<Boleto | null>(null);
  const [novoParcelamento, setNovoParcelamento] = useState<number | null>(null);
  const [flex, setFlex] = useState(false);
  const [faixas, setFaixas] = useState<{quantidade:number;valor:string}[]>([{quantidade:6,valor:""},{quantidade:30,valor:""}]);
  const [leitorAberto, setLeitorAberto] = useState(false);
  const [carneLidoAguardandoCadastro, setCarneLidoAguardandoCadastro] = useState(false);
  const [carneEditandoId, setCarneEditandoId] = useState<string | null>(null);

  const boletos = cad.boletos;
  const pagos = boletos.filter((b) => b.status === "pago");
  const totalPlano = (boletos.length ? boletos.reduce((s, b) => s + Number(b.valor || 0), 0) : 0);
  const totalPago = pagos.reduce((s, b) => s + Number(b.valor || 0), 0);
  const saldo = Math.max(0, totalPlano - totalPago);
  const pctValor = totalPlano > 0 ? Math.min(100, (totalPago / totalPlano) * 100) : 0;
  const total = boletos.length;
  const faixasOriginais = cad.planoOriginal?.faixas ?? (Number(cad.cicloFinanceiro?.versao)===1?cad.cicloFinanceiro?.resultado?.faixas:undefined);
  const resumo = useMemo(() => resumoParcelamento(boletos,cad.historico),[boletos,cad.historico]);
  const quantidadeNova = flex ? faixas.reduce((s,f)=>s+f.quantidade,0) : novoParcelamento ?? (resumo.totalAtual || cad.quantidade);
  const planoPorFaixas = flex;
  const faixasJson = JSON.stringify(flex ? faixas.map(f=>({quantidade:f.quantidade,valor:f.valor.trim()===""?null:Number(f.valor.replace(",","."))})) : [{quantidade:quantidadeNova,valor:cad.parcelaNumero}]);
  const previa = simularNovoParcelamento(boletos,quantidadeNova);
  const progresso = total > 0 ? (pagos.length / total) * 100 : 0;
  const faltam = Math.max(0, cad.metaParcelas - cad.pagas);
  const financeiroHistorico = useMemo(() => cad.historico.filter(ehHistoricoFinanceiro), [cad.historico]);
  const [previaReal,setPreviaReal]=useState<{assinatura:string;saldo:number;creditoAnterior:number;totalBruto:number;parcelaMinima:number;parcelaMaxima:number;totalPlano:number;pagasAnteriores:number;faixas?:{quantidade:number;primeira:number;ultima:number;valorMinimo:number;valorMaximo:number}[]}|null>(null);
  const [erroPrevia,setErroPrevia]=useState("");
  const [idempotencia,setIdempotencia]=useState("");
  useEffect(()=>{
    if(modal?.tipo!=="ajuste")return;
    const controller=new AbortController();setPreviaReal(null);setErroPrevia("");setIdempotencia(crypto.randomUUID());
    fetch(`/api/admin/clientes/${cad.cliente?.id}/boletos`,{method:boletos.length?"PATCH":"POST",headers:{"Content-Type":"application/json"},signal:controller.signal,body:JSON.stringify({planoManual:true,previa:true,...(boletos.length?{renegociarParaParcelas:quantidadeNova}:{}),quantidadeParcelas:quantidadeNova,valorContrato:cad.cartaNumero,valorParcela:cad.parcelaNumero,valorTotalPlano:cad.totalNumero,primeiroVencimento:cad.vencimento,faixasParcelas:JSON.parse(faixasJson)})})
    .then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.erro??"Não foi possível conferir a renegociação.");setPreviaReal(d.previa);})
    .catch(e=>{if(!controller.signal.aborted)setErroPrevia(e instanceof Error?e.message:"Não foi possível conferir a renegociação.");});
    return ()=>controller.abort();
  },[modal?.tipo,cad.cliente?.id,quantidadeNova,cad.quantidade,cad.cartaNumero,cad.parcelaNumero,cad.totalNumero,cad.vencimento,flex,planoPorFaixas,faixasJson,boletos.length]);


  useEffect(() => {
    if (!menu) return;
    const fechar = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest("[data-parcela-menu]")) setMenu(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setMenu(null); } };
    document.addEventListener("pointerdown", fechar);
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("pointerdown", fechar); document.removeEventListener("keydown", esc, true); };
  }, [menu]);

  async function salvarPlano() {
    if (!editandoPlano && boletos.length) return;
    const quantidadeEscolhida = flex || boletos.length ? quantidadeNova : cad.quantidade;
    if (!Number.isInteger(quantidadeEscolhida) || quantidadeEscolhida < 1 || quantidadeEscolhida > 240) {
      toast.error("Informe um número inteiro de 1 a 240 parcelas.");
      return;
    }
    if (flex) {
      const invalida = faixas.findIndex((f,i)=>!Number.isInteger(f.quantidade)||f.quantidade<1||
        (f.valor.trim()==="" ? i!==faixas.length-1 : !/^\d+(?:[,.]\d{1,2})?$/.test(f.valor.trim())||Number(f.valor.replace(",","."))<=0));
      if (invalida>=0) { toast.error(`Confira a quantidade e o valor da faixa ${invalida+1}. Use um valor como 300,00; somente o último valor pode ficar em branco.`); return; }
    }
    if (!flex && cad.parcelaNumero<=0) { toast.error("Informe o valor da parcela."); return; }
    if (!cad.vencimento) { toast.error("Informe o próximo vencimento."); return; }
    setModal({ tipo: "ajuste" });
  }
  useImperativeHandle(ref, () => ({ salvar: salvarPlano, editando: () => editandoPlano || boletos.length === 0 }));

  function abrirMenu(e: MouseEvent<HTMLButtonElement>, b: Boleto) {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    const largura = 190, altura = 286;
    const left = Math.max(8, Math.min(r.right - largura, window.innerWidth - largura - 8));
    const top = r.bottom + 4 + altura > window.innerHeight ? Math.max(8, r.top - altura - 4) : r.bottom + 4;
    setMenu({ b, left, top });
  }
  function acao(a: string, b: Boleto) {
    setMenu(null);
    const st = statusParcela(b, hoje);
    if (a === "detalhes") setModal({ tipo: "detalhes", b });
    if (a === "editar") {
      if (st === "paid" || st === "review") { toast.error("Parcelas pagas ou em conferência preservam o histórico. Use as ações financeiras específicas."); return; }
      setEditValor(String(b.valor ?? "")); setEditVenc(b.data_vencimento ?? ""); setEditStatus(st === "suspended" ? "suspended" : "pending");
      setModal({ tipo: "editar", b });
    }
    if (a === "excluir") { if (st === "paid" || st === "review") toast.error("Parcelas pagas ou em conferência não podem ser excluídas."); else setModal({ tipo: "excluir", b }); }
    if (a === "baixa") { if (b.conta_azul) { toast.info("Pagamento controlado pela Conta Azul: confirme a baixa lá e use Sincronizar agora."); return; } cad.abrirBaixaManual(b); }
    if (a === "vinculo") setModal({ tipo: "vinculo", b });
    if (a === "sincronizar") void sincronizarComContaAzul(b);
    if (a === "anexar") { setAnexoAlvo(b); requestAnimationFrame(() => anexoRef.current?.click()); }
    if (a === "confirmar") setModal({ tipo: "confirmar", b });
    if (a === "rejeitar") { setMotivo(""); setModal({ tipo: "rejeitar", b }); }
    if (a === "reabrir") {
      if (b.status === "nao_pago" && !b.suspensa) { toast.info("Esta parcela já está em aberto."); return; }
      setModal({ tipo: "reabrir", b });
    }
  }

  /** Relê a parcela na Conta Azul (só leitura lá) e aplica a confirmação de pagamento, se houver. */
  async function sincronizarComContaAzul(b: Boleto) {
    try {
      const r = await fetch(`/api/admin/integrations/conta-azul/parcelas/${b.id}/sincronizar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.erro ?? "Não foi possível sincronizar com a Conta Azul.");
      const texto: Record<string, string> = { baixa_aplicada: "Pagamento confirmado na Conta Azul: parcela atualizada.", conflito: "Divergência encontrada: enviada para revisão.", sem_mudanca: "Nada novo na Conta Azul para esta parcela." };
      toast.success(texto[d.resultado] ?? "Sincronizado.");
      await cad.carregarBoletos();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao sincronizar."); }
  }

  async function salvarEdicao(b: Boleto) {
    const valor = Number(String(editValor).replace(",", "."));
    if (!editVenc || !Number.isFinite(valor) || valor <= 0) { toast.error("Preencha vencimento e valor corretamente."); return; }
    const ok = await cad.alterarParcela(b, { acao: "editar", valor, dataVencimento: editVenc }, "Parcela atualizada com sucesso.");
    if (!ok) return;
    const estava = statusParcela(b, hoje) === "suspended";
    if (editStatus === "suspended" && !estava) await cad.alterarParcela(b, { acao: "suspender" }, "Parcela suspensa.");
    if (editStatus !== "suspended" && estava) await cad.alterarParcela(b, { acao: "reabrir" }, "Parcela reaberta.");
    setModal(null);
  }
  function limparFormularioCarne() {
    cad.setNovoCarneBanco("");
    cad.setNovoCarneIdentificador("");
    cad.setNovoCarneData("");
    cad.setNovoCarneQuantidade(cad.quantidade);
  }

  function iniciarLeituraCarne() {
    limparFormularioCarne();
    setCarneEditandoId(null);
    setCarneLidoAguardandoCadastro(false);
    setLeitorAberto(true);
  }

  function concluirLeituraCarne(dados?: LeituraCarneConcluida) {
    cad.setNovoCarneBanco(dados?.instituicao ?? "");
    cad.setNovoCarneIdentificador("");
    cad.setNovoCarneData("");
    cad.setNovoCarneQuantidade(dados?.quantidadeParcelas && dados.quantidadeParcelas > 0 ? dados.quantidadeParcelas : cad.quantidade);
    setCarneEditandoId(null);
    setCarneLidoAguardandoCadastro(true);
    void cad.carregarBoletos();
    void cad.carregarPerfilExtra();
  }

  function iniciarEdicaoCarne(carne: Carne) {
    cad.setNovoCarneBanco(carne.instituicao_financeira);
    cad.setNovoCarneIdentificador(carne.identificador_externo);
    cad.setNovoCarneData(carne.data_geracao?.slice(0, 10) ?? "");
    cad.setNovoCarneQuantidade(carne.quantidade_parcelas);
    setCarneLidoAguardandoCadastro(false);
    setCarneEditandoId(carne.id);
  }

  async function salvarCadastroCarne(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const ok = carneEditandoId ? await cad.editarCarne(carneEditandoId) : await cad.criarCarne(e);
    if (!ok) return;
    setCarneEditandoId(null);
    setCarneLidoAguardandoCadastro(false);
    limparFormularioCarne();
  }

  function cancelarCadastroCarne() {
    setCarneEditandoId(null);
    setCarneLidoAguardandoCadastro(false);
    limparFormularioCarne();
  }


  if (cad.carregandoFin && boletos.length === 0) return <div className={styles.stack}><div className={styles.loading} aria-busy="true"><div className={styles.skeleton} /><div className={styles.skeleton} /><div className={styles.skeleton} /></div><div className={styles.loading}><div className={styles.skeleton} /><div className={styles.skeleton} /></div></div>;

  return <div className={`${styles.stack} ${styles.financeStack}`}>
    <input ref={anexoRef} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; const alvo = anexoAlvo; setAnexoAlvo(null); if (f && alvo) void cad.anexarComprovante(alvo, f); }} />

    <ComprovanteBanner cad={cad} onConfirmar={(b) => setModal({ tipo: "confirmar", b })} onRejeitar={(b) => { setMotivo(""); setModal({ tipo: "rejeitar", b }); }} />

    {completo && podeContaAzul && cad.cliente?.id ? <ContaAzulVinculo clienteId={cad.cliente.id} cpf={cad.cpf} temFinanceiro={total > 0} modo="financeiro" onAlterado={() => void cad.carregarBoletos()} /> : null}

    {completo && total > 0 && <>
      <article className={`${styles.card} ${styles.financeCard}`}>
        <div className={styles.cardHead}><div role="heading" aria-level={3} className={styles.cardTitle}><DrawerIcon name="finance" aria-hidden="true" />Resumo financeiro</div><span className={`${styles.finBadge} ${cad.vencidas > 0 ? styles.suspended : styles.active}`}>● {cad.situacao}</span></div>
        <div className={styles.cardBody}><div className={styles.summary}>
          <Kpi label="Valor total do plano" value={formatCurrency(totalPlano)} />
          <Kpi label="Carta de crédito" value={formatCurrency(cad.cartaNumero)} />
          <Kpi label="Saldo em aberto" value={formatCurrency(saldo)} sub={`${Math.round(100 - pctValor)}% do plano`} cls={styles.openValue} />
          <Kpi label="Parcelas pagas" value={`${pagos.length} de ${total}`} sub={cad.vencidas > 0 ? `${cad.vencidas} vencida(s)` : `${Math.round(progresso)}% concluído`} />
        </div></div>
      </article>

      <article className={`${styles.card} ${styles.financeCard}`}>
        <div className={styles.cardHead}><div role="heading" aria-level={3} className={styles.cardTitle}><DrawerIcon name="wallet" aria-hidden="true" />Progresso por parcelas</div></div>
        <div className={styles.cardBody}><div className={styles.progressLayout}>
          <div style={{ display: "grid", placeItems: "center" }}>
            <div className={`${styles.ring} ${cad.elegivel ? styles.eligible : ""}`} role="img" aria-label={`${Math.round(progresso)}% das parcelas pagas`} style={{ "--progress": Math.max(0, Math.min(100, progresso)).toFixed(2) } as CSSProperties}><span className={styles.ringValue}>{Math.round(progresso)}%</span></div>
          </div>
          <div className={styles.progressCopy}><strong>{pagos.length} de {total} parcelas pagas</strong><p><DrawerIcon name="info" style={{ width: 13, height: 13, marginRight: 5, verticalAlign: "-2px", color: "#AD686B" }} aria-hidden="true" />A cliente se torna elegível após {cad.percentualMeta}% das parcelas pagas ({cad.metaParcelas} de {total}).</p></div>
          <div className={styles.eligibility}>
            {cad.elegivel
              ? <><div className={styles.eligibilityMain}><DrawerIcon name="check" width={15} height={15} aria-hidden="true" />Percentual mínimo atingido</div><span className={styles.eligibleBadge}>✓ Elegível</span><p>A solicitação de liberação financeira fica disponível no app.</p></>
              : <><div className={styles.eligibilityMain}><DrawerIcon name="alert" width={15} height={15} aria-hidden="true" />{faltam === 1 ? "Falta 1 parcela" : `Faltam ${faltam} parcelas`} para a liberação.</div><p>Com {cad.percentualMeta}% das parcelas pagas, a cliente pode solicitar os próximos passos no app.</p></>}
          </div>
        </div></div>
      </article>
    </>}

    {completo && <div className={styles.stack}>
      <article className={`${styles.card} ${styles.financeCard}`}>
        <div className={styles.cardHead}>
          <div role="heading" aria-level={3} className={styles.cardTitle}><DrawerIcon name="document" aria-hidden="true" />Plano financeiro</div>
          {total>0 && <button className={editandoPlano?styles.cancel:styles.edit} type="button" onClick={()=>{
            if(editandoPlano){setEditandoPlano(false);setFlex(false);void cad.carregarBoletos();return;}
            setNovoParcelamento(resumo.totalAtual);setAlterarCarta(false);cad.setVencimento(resumo.proxima?.data_vencimento??boletos[0]?.data_vencimento??"");
            const salvas=cad.cicloFinanceiro?.resultado?.faixasConfiguradas;setFlex(Boolean(salvas&&salvas.length>1));if(salvas)setFaixas(salvas.map(f=>({quantidade:f.quantidade,valor:f.valor==null?"":String(f.valor)})));setEditandoPlano(true);
          }}>{editandoPlano?"Cancelar":"Novo parcelamento"}</button>}
        </div>
        <div className={styles.cardBody}>
          {total>0 && <div className={styles.finChangeGrid} aria-label="Plano original">
            <Info label="Carta de crédito" value={formatCurrency(cad.planoOriginal?.carta??cad.cliente?.valor_contrato??cad.cartaNumero)}/>
            <Info label="Início do plano" value={formatDate(cad.planoOriginal?.inicio??cad.cliente?.inicio_plano??boletos[0]?.data_vencimento)}/>
            <Info label="Nº de parcelas" value={`${cad.planoOriginal?.quantidade??resumo.parcelasOriginais} parcelas`}/>
            <Info label="Valor original da parcela" value={formatCurrency(cad.planoOriginal?.valorParcela??Number(boletos[0]?.valor??0))}/>
          </div>}
          {total>0 && faixasOriginais && faixasOriginais.length>1 && <div className={styles.finInfo}>
            {faixasOriginais.map((f,i)=><Info key={i} label={`Faixa original ${i+1}`} value={`${f.quantidade}x de ${f.valorMinimo===f.valorMaximo?formatCurrency(f.valorMinimo):`${formatCurrency(f.valorMinimo)} a ${formatCurrency(f.valorMaximo)}`}`}/>)}
          </div>}
          {(editandoPlano||!total) ? <motion.section className={total?styles.finChangeGroup:undefined} initial={movimentoReduzido?false:{opacity:0,y:6}} animate={{opacity:1,y:0}} transition={{duration:.18}} aria-label={total?"Novo parcelamento":"Criar plano financeiro"}>
            {total>0 && <div className={styles.finChangeHeading}>Novo parcelamento</div>}
            <div className={styles.formGrid}>
              {total>0 && <label className={styles.span2}><input type="checkbox" checked={alterarCarta} onChange={e=>setAlterarCarta(e.target.checked)}/> Alterar carta de crédito</label>}
              {(!total||alterarCarta) && <Field label={total?"Novo valor da carta de crédito":"Carta de crédito"} id="fin-carta"><input id="fin-carta" className={styles.input} inputMode="decimal" value={cad.carta} onChange={e=>cad.atualizarCarta(e.target.value)}/></Field>}
              <Field label={total?"Próximo vencimento":"Início do plano"} id="fin-venc"><input id="fin-venc" className={styles.input} type="date" value={cad.vencimento} onChange={e=>cad.setVencimento(e.target.value)}/></Field>
              {!flex && <Field label="Nº de parcelas" id="fin-qtd"><QuantidadeParcelasField id="fin-qtd" value={total?quantidadeNova:cad.quantidade} onChange={q=>total?setNovoParcelamento(q):cad.atualizarQuantidade(String(q))}/></Field>}
              {!flex && <Field label={total?"Novo valor da parcela":"Valor original da parcela"} id="fin-parc"><input id="fin-parc" className={styles.input} inputMode="decimal" value={cad.parcela} onChange={e=>cad.atualizarParcela(e.target.value)}/></Field>}
              <div className={styles.span2}><label><input type="checkbox" checked={flex} onChange={e=>{setFlex(e.target.checked);if(e.target.checked){const q=total?quantidadeNova:cad.quantidade;const primeiras=Math.min(6,Math.max(1,q-1));setFaixas([{quantidade:primeiras,valor:String(cad.parcelaNumero)},{quantidade:Math.max(1,q-primeiras),valor:""}]);}}}/> Contrato Flex — valores por faixa de parcelas</label></div>
          {flex && <div className={styles.span2}>
            {faixas.map((f,i)=><div key={i} className={styles.formGrid}>
              <Field label={`Faixa ${i+1} — quantidade`} id={`flex-q-${i}`}><input id={`flex-q-${i}`} className={styles.input} type="number" min={1} max={240} step={1} value={f.quantidade||""} onChange={e=>setFaixas(atual=>atual.map((x,j)=>j===i?{...x,quantidade:Number(e.target.value)}:x))}/></Field>
              <Field label="Valor de cada parcela (R$)" id={`flex-v-${i}`}><input id={`flex-v-${i}`} className={styles.input} inputMode="decimal" value={f.valor} placeholder={i===faixas.length-1?"Saldo restante (automático)":"Ex.: 300,00"} onChange={e=>setFaixas(atual=>atual.map((x,j)=>j===i?{...x,valor:e.target.value}:x))}/></Field>
              {faixas.length>2 && <button type="button" className={styles.cancel} onClick={()=>setFaixas(atual=>atual.filter((_,j)=>j!==i))}>Remover faixa {i+1}</button>}
            </div>)}
            <button type="button" className={styles.edit} disabled={faixas.length>=20} onClick={()=>setFaixas(atual=>[...atual,{quantidade:1,valor:""}])}>+ Adicionar faixa de parcelas</button>
            <p className={styles.muted}>Total: {quantidadeNova} parcelas. Informe os valores por faixa ou deixe apenas o último valor em branco para distribuir o saldo restante. O total é a soma dos valores informados.</p>
            {faixas.at(-1)?.valor.trim()==="" && <Field label="Total do plano para calcular a última faixa" id="flex-total"><input id="flex-total" className={styles.input} inputMode="decimal" value={cad.total} onChange={e=>cad.atualizarTotal(e.target.value)}/></Field>}
          </div>}

              <div className={styles.finChangeWide}><Info label="Total do novo plano" value={formatCurrency(flex?(faixas.some(f=>!f.valor.trim())?cad.totalNumero:faixas.reduce((s,f)=>s+f.quantidade*Number(f.valor.replace(",",".")),0)):quantidadeNova*cad.parcelaNumero)}/></div>
              <div className={styles.span2}><button className={`${styles.modalBtn} ${styles.primary}`} type="button" disabled={cad.salvandoFin} onClick={()=>void salvarPlano()}>Conferir e salvar parcelamento</button></div>
            </div>
          </motion.section> : (resumo.atualizado||Number(cad.cicloFinanceiro?.versao??0)>1||cad.boletosHistoricos.length>0) && <section className={styles.finChangeGroup} aria-label="Parcelamento atualizado">
            <div className={styles.finChangeHeading}>Parcelamento atual</div>
            <div className={styles.finChangeGrid}>
              {cad.planoOriginal&&Math.abs(cad.cartaNumero-cad.planoOriginal.carta)>.009&&<Info label="Nova carta de crédito" value={formatCurrency(cad.cartaNumero)}/>}
              <Info label="Novo valor da parcela" value={formatCurrency(Number(resumo.proxima?.valor??boletos[0]?.valor??0))}/>
              <Info label="Nº de parcelas" value={`${total} parcelas`}/>
              <Info label="Próximo vencimento" value={resumo.proxima?formatDate(resumo.proxima.data_vencimento):"Plano quitado"}/>
              <Info label="Total do plano atual" value={formatCurrency(totalPlano)}/>
              {cad.cicloFinanceiro?.resultado?.faixas?.map((f,i)=><Info key={i} label={`Parcelas ${f.primeira} a ${f.ultima}`} value={`${f.quantidade}x de ${f.valorMinimo===f.valorMaximo?formatCurrency(f.valorMinimo):`${formatCurrency(f.valorMinimo)} a ${formatCurrency(f.valorMaximo)}`}`}/>)}
            </div>
          </section>}
        </div>
      </article>
    </div>}

    {cad.boletosHistoricos.some(b=>b.status==="pago")&&<article className={`${styles.card} ${styles.financeCard}`}>
      <div className={styles.cardHead}><div className={styles.cardTitle}>Pagamentos dos planos anteriores</div></div>
      <div className={styles.cardBody}><p className={styles.muted}>Preservados no administrativo. Não contam no progresso do plano atual da cliente.</p>
      <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Parcela anterior</th><th>Valor</th><th>Status</th><th>Pagamento</th><th>Comprovante</th></tr></thead>
      <tbody>{cad.boletosHistoricos.filter(b=>b.status==="pago").map(b=><tr key={b.id}><td>{b.numero_parcela}/{b.total_parcelas}</td><td>{formatCurrency(Number(b.valor))}</td><td>Pago</td><td>{formatDate(b.data_pagamento)}</td><td>{b.comprovante_url?<a href={cad.comprovanteHref(b)} target="_blank" rel="noopener noreferrer">Abrir</a>:"—"}</td></tr>)}</tbody></table></div></div>
    </article>}



    <article className={`${styles.card} ${styles.financeCard}`}>
      {completo && <div className={styles.cardHead}><div role="heading" aria-level={3} className={styles.cardTitle}><DrawerIcon name="document" aria-hidden="true" />Parcelas do plano atual</div>{cad.carregandoFin ? <span className={styles.muted}>Atualizando…</span> : null}</div>}
      <div className={styles.cardBody} style={{ paddingTop: 3 }}>
        <div className={styles.tableWrap}><table className={styles.table}>
          <thead><tr><th>Parcela</th><th>Vencimento</th><th>Valor</th><th>Status</th><th>Pagamento</th><th>Comprovante</th><th>Ações</th></tr></thead>
          <tbody>{boletos.length ? boletos.map((b) => {
            const st = statusParcela(b, hoje);
            return <tr key={b.id} className={styles.installmentInteractive} tabIndex={0} aria-label={`Parcela ${b.numero_parcela}: ${PARCELA_LABEL[st]}`}
              onClick={(e) => { if ((e.target as HTMLElement).closest("button,a")) return; setModal({ tipo: "detalhes", b }); }}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setModal({ tipo: "detalhes", b }); } }}>
              <td>{b.numero_parcela}/{b.total_parcelas || total}</td><td>{formatDate(b.data_vencimento)}</td><td>{formatCurrency(b.valor)}</td>
              <td><span className={`${styles.pill} ${pillClass(st)}`}>{PARCELA_LABEL[st]}</span></td><td>{formatDate(b.data_pagamento)}</td>
              <td>{b.comprovante_url ? <a className={styles.rowBtn} href={cad.comprovanteHref(b)} target="_blank" rel="noreferrer" aria-label={`Ver comprovante da parcela ${b.numero_parcela}`}><DrawerIcon name="document" /></a> : <button className={styles.rowBtn} type="button" disabled aria-label="Sem comprovante"><DrawerIcon name="document" /></button>}</td>
              <td><button className={styles.rowBtn} data-parcela-menu type="button" aria-haspopup="menu" aria-label={`Ações da parcela ${b.numero_parcela}`} onClick={(e) => abrirMenu(e, b)}><DrawerIcon name="dots" /></button></td>
            </tr>;
          }) : <tr><td colSpan={7}><div className={styles.empty}>Nenhuma parcela cadastrada. Crie o financeiro acima.</div></td></tr>}</tbody>
        </table></div>
      </div>
    </article>


    {completo && <article className={`${styles.card} ${styles.financeCard}`}>
      <div className={styles.cardHead}>
        <div role="heading" aria-level={3} className={styles.cardTitle}><DrawerIcon name="bank" aria-hidden="true" />Carnês e importações</div>
      </div>
      <div className={`${styles.cardBody} ${styles.carneCardBody}`}>
        {carneEditandoId || carneLidoAguardandoCadastro ? <div className={styles.carneFormWrap}>
          <div className={styles.carneStep}>
            <span className={styles.carneStepIcon}><DrawerIcon name={carneEditandoId ? "edit" : "check"} aria-hidden="true" /></span>
            <div>
              <strong>{carneEditandoId ? "Editar identificação do carnê" : "Leitura concluída"}</strong>
              <span>{carneEditandoId ? "Atualize os dados de identificação sem alterar as parcelas já importadas." : `${cad.novoCarneQuantidade || cad.quantidade} parcelas identificadas. Complete os dados para salvar este carnê.`}</span>
            </div>
          </div>
          <form className={styles.carneForm} onSubmit={(e) => void salvarCadastroCarne(e)}>
            <Field label="Instituição" id="carne-inst"><input id="carne-inst" className={styles.input} placeholder="Ex.: BRB" value={cad.novoCarneBanco} onChange={(e) => cad.setNovoCarneBanco(e.target.value)} autoFocus /></Field>
            <Field label="Identificador" id="carne-id"><input id="carne-id" className={styles.input} placeholder="Número ou referência do carnê" value={cad.novoCarneIdentificador} onChange={(e) => cad.setNovoCarneIdentificador(e.target.value)} /></Field>
            <Field label="Data de geração" id="carne-data" wide><input id="carne-data" className={styles.input} type="date" value={cad.novoCarneData} onChange={(e) => cad.setNovoCarneData(e.target.value)} /></Field>
            <div className={styles.carneFormActions}>
              <button type="button" className={`${styles.modalBtn} ${styles.secondary}`} onClick={cancelarCadastroCarne} disabled={cad.criandoCarne}>Cancelar</button>
              <button type="submit" className={`${styles.modalBtn} ${styles.primary}`} disabled={cad.criandoCarne}>{cad.criandoCarne ? "Salvando..." : carneEditandoId ? "Salvar alterações" : "Registrar carnê"}</button>
            </div>
          </form>
        </div> : cad.carnes.length === 0 ? <button type="button" className={`${styles.dropzone} ${styles.carnePrimaryAction}`} onClick={iniciarLeituraCarne} disabled={!cad.cliente?.id}>
          <DrawerIcon name="upload" width={17} height={17} aria-hidden="true" />Ler carnê (PDF ou foto)
        </button> : <div className={styles.carneSavedArea}>
          <div className={styles.carneList}>
            {cad.carnes.map((carne) => <div key={carne.id} className={styles.carneSaved}>
              <div className={styles.carneSavedIcon}><DrawerIcon name="document" aria-hidden="true" /></div>
              <div className={styles.carneSavedMain}>
                <strong>Carnê de {carne.quantidade_parcelas} parcelas anexado</strong>
                <span>{carne.instituicao_financeira} · {carne.identificador_externo}</span>
                <small>Gerado em {formatDate(carne.data_geracao)}</small>
              </div>
              <div className={styles.carneSavedActions}>
                <button type="button" className={styles.edit} onClick={() => iniciarEdicaoCarne(carne)}><DrawerIcon name="edit" aria-hidden="true" />Editar</button>
                <button type="button" className={styles.cancel} onClick={() => setModal({ tipo: "excluir-carne", carne })}>Excluir</button>
              </div>
            </div>)}
          </div>
          <button type="button" className={styles.carneAdd} onClick={iniciarLeituraCarne} disabled={!cad.cliente?.id}>
            <DrawerIcon name="upload" width={15} height={15} aria-hidden="true" />Adicionar outro carnê
          </button>
        </div>}
      </div>
    </article>}

    {leitorAberto && cad.cliente?.id && <LeitorCarneModal clienteId={cad.cliente.id} onClose={() => setLeitorAberto(false)} onImportado={concluirLeituraCarne} />}

    {completo && <article className={`${styles.card} ${styles.financeCard}`}>
      <div className={styles.cardHead}><div role="heading" aria-level={3} className={styles.cardTitle}><DrawerIcon name="history" aria-hidden="true" />Histórico financeiro</div>{financeiroHistorico.length > 4 ? <button className={styles.linkBtn} type="button" onClick={() => setHistoricoTodo((v) => !v)}>{historicoTodo ? "Mostrar menos" : "Ver todos"}</button> : null}</div>
      <div className={styles.cardBody}>{financeiroHistorico.length ? <div className={styles.history}>
        {(historicoTodo ? financeiroHistorico : financeiroHistorico.slice(0, 4)).map((h) => { const d = descreverHistorico(h); return <div key={h.id} className={`${styles.historyRow} ${d.tipo === "payment" ? styles.payment : ""}`}><div className={styles.historyDate}>{formatDate(h.created_at)}</div><div className={styles.historyEvent}>{d.texto}</div><div className={styles.historyAuthor}>Por {d.autor}</div></div>; })}
      </div> : <div className={styles.empty}>Nenhum evento financeiro registrado.</div>}</div>
    </article>}

    {/* Portal no body: o menu usa position:fixed com coordenadas da tela, e
        qualquer ancestral com transform/animação (ex.: .financeStack) o
        deslocaria para fora da área visível. */}
    {menu && typeof document !== "undefined" && createPortal(<div className={styles.root}><div className={styles.menu} data-parcela-menu role="menu" style={{ left: menu.left, top: menu.top }}>
      {menu.b.conta_azul ? <>
        {/* Parcela vinculada: o pagamento é confirmado na Conta Azul e sincronizado para cá. */}
        <div className={styles.statusMenuNote} role="note">Pagamento controlado pela Conta Azul</div>
        <button type="button" role="menuitem" onClick={() => acao("sincronizar", menu.b)}>Sincronizar agora</button>
        <button type="button" role="menuitem" onClick={() => acao("vinculo", menu.b)}>Ver vínculo</button>
        <button type="button" role="menuitem" onClick={() => acao("detalhes", menu.b)}>Ver detalhes</button>
        {menu.b.comprovante_url && <a role="menuitem" className={styles.menuLink} href={cad.comprovanteHref(menu.b)} target="_blank" rel="noreferrer" onClick={() => setMenu(null)}>Ver comprovante</a>}
        {menu.b.status === "pendente_confirmacao" && <button type="button" role="menuitem" onClick={() => acao("rejeitar", menu.b)}>Rejeitar comprovante</button>}
      </> : <>
      <button type="button" role="menuitem" onClick={() => acao("detalhes", menu.b)}>Ver detalhes</button>
      <button type="button" role="menuitem" onClick={() => acao("editar", menu.b)}>Editar parcela</button>
      {menu.b.status === "pendente_confirmacao" ? <>
        {menu.b.comprovante_url && <a role="menuitem" className={styles.menuLink} href={cad.comprovanteHref(menu.b)} target="_blank" rel="noreferrer" onClick={() => setMenu(null)}>Ver comprovante</a>}
        <button type="button" role="menuitem" onClick={() => acao("confirmar", menu.b)}>Confirmar comprovante</button>
        <button type="button" role="menuitem" onClick={() => acao("rejeitar", menu.b)}>Rejeitar comprovante</button>
      </> : menu.b.status === "pago" ? (menu.b.comprovante_url ? <a role="menuitem" className={styles.menuLink} href={cad.comprovanteHref(menu.b)} target="_blank" rel="noreferrer" onClick={() => setMenu(null)}>Ver comprovante</a> : null) : <>
        <button type="button" role="menuitem" onClick={() => acao("baixa", menu.b)}>Registrar pagamento</button>
        {menu.b.comprovante_url ? <a role="menuitem" className={styles.menuLink} href={cad.comprovanteHref(menu.b)} target="_blank" rel="noreferrer" onClick={() => setMenu(null)}>Ver comprovante</a> : <button type="button" role="menuitem" onClick={() => acao("anexar", menu.b)}>Anexar comprovante</button>}
      </>}
      {(menu.b.status !== "nao_pago" || menu.b.suspensa) && <button type="button" role="menuitem" onClick={() => acao("reabrir", menu.b)}>Voltar para em aberto</button>}
      <div className={styles.separator} /><button className={styles.danger} type="button" role="menuitem" onClick={() => acao("excluir", menu.b)}>Excluir parcela</button>
      </>}
    </div></div>, document.body)}

    {modal?.tipo === "vinculo" && modal.b.conta_azul && <Shell titulo={`Vínculo Conta Azul · parcela ${modal.b.numero_parcela}/${modal.b.total_parcelas || total}`} onClose={() => setModal(null)}>
      <div className={styles.modalGrid}>
        <Info label="Situação" value={modal.b.conta_azul.estado === "conflito" ? "Em revisão" : "Vinculada"} />
        <Info label="Última sincronização" value={formatDate(modal.b.conta_azul.ultimaSincronizacao)} />
        <Info wide label="Parcela na Conta Azul" value={modal.b.conta_azul.parcelaId} />
        <Info wide label="Evento na Conta Azul" value={modal.b.conta_azul.eventoId ?? ""} />
        <Info wide label="Baixa registrada" value={modal.b.conta_azul.baixaId ? `${modal.b.conta_azul.baixaId} (${modal.b.conta_azul.baixaOrigem === "conta_azul" ? "confirmada na Conta Azul" : "registrada antes do vínculo"})` : "Ainda sem baixa na Conta Azul"} />
        <div className={`${styles.modalValue} ${styles.span2}`}>O pagamento desta parcela é confirmado na Conta Azul. O comprovante da cliente continua sendo analisado aqui; depois da baixa na Conta Azul, use Sincronizar agora (ou aguarde a leitura automática).</div>
      </div>
      <div className={styles.modalActions}><button className={`${styles.modalBtn} ${styles.secondary}`} type="button" onClick={() => setModal(null)}>Fechar</button><button className={`${styles.modalBtn} ${styles.primary}`} type="button" onClick={() => { const b = modal.b; setModal(null); void sincronizarComContaAzul(b); }}>Sincronizar agora</button></div>
    </Shell>}

    {modal?.tipo === "detalhes" && <Shell titulo="Detalhes da parcela" onClose={() => setModal(null)}>
      <div className={styles.modalGrid}>
        <Box label="Parcela" value={`${modal.b.numero_parcela} de ${modal.b.total_parcelas || total}`} />
        <Box label="Vencimento" value={formatDate(modal.b.data_vencimento)} />
        <Box label="Valor" value={formatCurrency(modal.b.valor)} />
        <Box label="Status" value={PARCELA_LABEL[statusParcela(modal.b, hoje)]} />
        <Box label="Pagamento" value={formatDate(modal.b.data_pagamento)} />
        <Box label="Comprovante" value={modal.b.comprovante_url ? "Disponível" : "—"} />
        {modal.b.observacoes ? <div className={`${styles.modalValue} ${styles.span2}`}><b>Observações</b>{modal.b.observacoes}</div> : null}
      </div>
    </Shell>}

    {modal?.tipo === "editar" && <Shell titulo={`Editar parcela ${modal.b.numero_parcela}`} onClose={() => !cad.alterandoParcela && setModal(null)}>
      <form onSubmit={(e) => { e.preventDefault(); void salvarEdicao(modal.b); }}>
        <div className={styles.modalGrid}>
          <Box label="Parcela" value={`${modal.b.numero_parcela} de ${modal.b.total_parcelas || total}`} />
          <Field label="Vencimento" id="ed-venc"><input id="ed-venc" className={styles.input} type="date" value={editVenc} onChange={(e) => setEditVenc(e.target.value)} /></Field>
          <Field label="Valor" id="ed-valor"><input id="ed-valor" className={styles.input} inputMode="decimal" value={editValor} onChange={(e) => setEditValor(e.target.value)} /></Field>
          <Field label="Status" id="ed-status"><select id="ed-status" className={styles.input} value={editStatus} onChange={(e) => setEditStatus(e.target.value === "suspended" ? "suspended" : "pending")}><option value="pending">Em aberto</option><option value="suspended">Suspensa</option></select></Field>
          <div className={`${styles.modalValue} ${styles.span2}`}><b>Pagamento e comprovante</b>Use "Registrar pagamento" ou "Anexar comprovante" para manter a trilha financeira.</div>
        </div>
        <Acoes busy={cad.alterandoParcela} rotulo="Salvar parcela" onCancel={() => setModal(null)} />
      </form>
    </Shell>}

    {modal?.tipo === "reabrir" && <Shell titulo="Voltar parcela para em aberto" onClose={() => !cad.alterandoParcela && setModal(null)}>
      <div className={styles.warning}>
        <strong>Parcela {modal.b.numero_parcela}/{modal.b.total_parcelas || total} voltará para em aberto.</strong><br />
        {modal.b.status === "pago"
          ? "O pagamento será estornado no controle interno, sairá do total pago e o progresso/elegibilidade será recalculado. O histórico financeiro será preservado para auditoria."
          : modal.b.status === "pendente_confirmacao"
            ? "A conferência atual será cancelada e a parcela ficará novamente disponível para pagamento."
            : "A suspensão ou estado atual será removido e a parcela voltará ao fluxo normal de cobrança."}
      </div>
      <div className={styles.modalActions}>
        <button className={`${styles.modalBtn} ${styles.secondary}`} type="button" onClick={() => setModal(null)}>Cancelar</button>
        <button className={`${styles.modalBtn} ${styles.primary}`} type="button" disabled={cad.alterandoParcela} onClick={async () => { if (await cad.alterarParcela(modal.b, { acao: "reabrir" }, "Parcela voltou para em aberto.")) setModal(null); }}>{cad.alterandoParcela ? "Atualizando..." : "Voltar para em aberto"}</button>
      </div>
    </Shell>}

    {modal?.tipo === "excluir-carne" && <Shell titulo="Excluir carnê" onClose={() => !cad.criandoCarne && setModal(null)}>
      <div className={styles.warning}><strong>Excluir o registro deste carnê?</strong><br />As parcelas e boletos já importados serão preservados. Apenas a identificação do carnê será removida.</div>
      <div className={styles.modalGrid} style={{ marginTop: 10 }}>
        <Box label="Carnê" value={`${modal.carne.quantidade_parcelas} parcelas`} />
        <Box label="Instituição" value={modal.carne.instituicao_financeira} />
      </div>
      <div className={styles.modalActions}>
        <button className={`${styles.modalBtn} ${styles.secondary}`} type="button" onClick={() => setModal(null)}>Cancelar</button>
        <button className={`${styles.modalBtn} ${styles.deleteBtn}`} type="button" disabled={cad.criandoCarne} onClick={async () => { if (await cad.excluirCarne(modal.carne.id)) setModal(null); }}>{cad.criandoCarne ? "Excluindo..." : "Excluir carnê"}</button>
      </div>
    </Shell>}

    {modal?.tipo === "excluir" && <Shell titulo="Excluir parcela" onClose={() => !cad.alterandoParcela && setModal(null)}>
      <div className={styles.warning}><strong>Esta ação remove a parcela {modal.b.numero_parcela}/{modal.b.total_parcelas || total}.</strong><br />O servidor recalcula o plano com base nas parcelas restantes.</div>
      <div className={styles.modalGrid} style={{ marginTop: 10 }}><Box label="Vencimento" value={formatDate(modal.b.data_vencimento)} /><Box label="Valor" value={formatCurrency(modal.b.valor)} /></div>
      <div className={styles.modalActions}><button className={`${styles.modalBtn} ${styles.secondary}`} type="button" onClick={() => setModal(null)}>Cancelar</button><button className={`${styles.modalBtn} ${styles.deleteBtn}`} type="button" disabled={cad.alterandoParcela} onClick={async () => { if (await cad.alterarParcela(modal.b, { acao: "excluir" }, "Parcela excluída com sucesso.")) setModal(null); }}>{cad.alterandoParcela ? "Excluindo..." : "Excluir parcela"}</button></div>
    </Shell>}


    {modal?.tipo === "confirmar" && <Shell titulo="Confirmar comprovante" onClose={() => !cad.validando && setModal(null)}>
      <div className={styles.warning}>Confirme o comprovante da parcela {modal.b.numero_parcela}/{modal.b.total_parcelas || total}. A confirmação dá baixa na parcela pelo fluxo financeiro auditado.</div>
      <div className={styles.modalActions}><button className={`${styles.modalBtn} ${styles.secondary}`} type="button" onClick={() => setModal(null)}>Cancelar</button><button className={`${styles.modalBtn} ${styles.primary}`} type="button" disabled={cad.validando} onClick={async () => { if (await cad.confirmarPagamento(modal.b)) setModal(null); }}>{cad.validando ? "Confirmando..." : "Confirmar comprovante"}</button></div>
    </Shell>}

    {modal?.tipo === "rejeitar" && <Shell titulo="Rejeitar comprovante" onClose={() => !cad.validando && setModal(null)}>
      <form onSubmit={async (e) => { e.preventDefault(); if (await cad.rejeitarComprovante(motivo, modal.b)) setModal(null); }}>
        <div className={styles.warning}>Informe o motivo da rejeição do comprovante da parcela {modal.b.numero_parcela}. A parcela volta para aberto e a cliente é avisada.</div>
        <div className={styles.field} style={{ marginTop: 10 }}><label htmlFor="rej-motivo">Motivo</label><textarea id="rej-motivo" className={styles.input} value={motivo} onChange={(e) => setMotivo(e.target.value)} required /></div>
        <Acoes busy={cad.validando} rotulo="Rejeitar comprovante" onCancel={() => setModal(null)} />
      </form>
    </Shell>}


    {modal?.tipo === "ajuste" && <Shell titulo={flex?"Confirmar contrato Flex":"Confirmar novo parcelamento"} onClose={() => !cad.salvandoFin && setModal(null)}>
      <div className={styles.warning}>O plano atual terá <strong>{quantidadeNova} parcelas</strong>, com os valores e vencimentos informados. Os pagamentos anteriores continuam visíveis neste painel e não entram no progresso do novo plano no app.</div>
      {erroPrevia?<p role="alert" className={styles.warning}>{erroPrevia}</p>:previaReal?<div className={styles.infoGrid}><Box label="Total do novo plano" value={formatCurrency(Number(previaReal.totalPlano))}/><Box label="Nº de parcelas" value={String(quantidadeNova)}/><Box label="Valor das parcelas" value={Number(previaReal.parcelaMinima)===Number(previaReal.parcelaMaxima)?formatCurrency(Number(previaReal.parcelaMinima)):`${formatCurrency(Number(previaReal.parcelaMinima))} a ${formatCurrency(Number(previaReal.parcelaMaxima))}`}/></div>:<p role="status">Conferindo valores e vencimentos…</p>}
      {previaReal?.faixas?.map((f,i)=><p key={i}>Parcelas {f.primeira} a {f.ultima}: {f.quantidade}x de {f.valorMinimo===f.valorMaximo?formatCurrency(f.valorMinimo):`${formatCurrency(f.valorMinimo)} a ${formatCurrency(f.valorMaximo)}`}</p>)}
      <div className={styles.modalActions}><button className={`${styles.modalBtn} ${styles.secondary}`} type="button" onClick={() => setModal(null)}>Cancelar</button><button className={`${styles.modalBtn} ${styles.primary}`} type="button" disabled={cad.salvandoFin||!previaReal} onClick={async () => { if(!previaReal)return;const sucesso=await cad.gerarOuAjustarParcelas(total?quantidadeNova:undefined,{assinatura:previaReal.assinatura,idempotencia},planoPorFaixas?JSON.parse(faixasJson):undefined); if(!sucesso)return; setNovoParcelamento(null); setFlex(false);cad.setVencimento(""); setModal(null); setEditandoPlano(false); }}>{cad.salvandoFin ? "Salvando..." : "Confirmar novo parcelamento"}</button></div>
    </Shell>}
  </div>;
});


/** Comprovante enviado pela cliente aguardando análise (confirmar/rejeitar). */
export function ComprovanteBanner({ cad, onConfirmar, onRejeitar }: { cad: ClienteCadastro; onConfirmar: (b: Boleto) => void; onRejeitar: (b: Boleto) => void }) {
  const aguardando = cad.aguardandoConferencia;
  if (!aguardando) return null;
  return <div className={styles.banner} role="region" aria-label="Comprovante aguardando análise">
      <span className={styles.kicker}>Comprovante aguardando análise</span>
      <div className={styles.bannerRow}><span>Parcela</span><b>{aguardando.numero_parcela} de {aguardando.total_parcelas}</b></div>
      <div className={styles.bannerRow}><span>Vencimento</span><b>{formatDate(aguardando.data_vencimento)}</b></div>
      <div className={styles.bannerRow}><span>Valor</span><b>{formatCurrency(aguardando.valor)}</b></div>
      <div className={styles.bannerActions}>
        {aguardando.comprovante_url && <a className={`${styles.modalBtn} ${styles.secondary} ${styles.linkLike}`} href={cad.comprovanteHref(aguardando)} target="_blank" rel="noreferrer"><DrawerIcon name="document" width={14} height={14} aria-hidden="true" />Ver comprovante</a>}
        <button type="button" className={`${styles.modalBtn} ${styles.secondary}`} disabled={cad.validando} onClick={() => onRejeitar(aguardando)}>Rejeitar</button>
        {aguardando.conta_azul
          ? <span className={styles.muted}>Pagamento controlado pela Conta Azul: depois de conferir, confirme a baixa lá; a sincronização atualiza esta parcela.</span>
          : <button type="button" className={`${styles.modalBtn} ${styles.primary}`} disabled={cad.validando} onClick={() => onConfirmar(aguardando)}>Confirmar pagamento</button>}
      </div>
    </div>;
}

/** Baixa manual (registrar pagamento) — renderizado no nível do drawer. */
export function BaixaManualModal({ cad }: { cad: ClienteCadastro }) {
  const [bancosDisponiveis, setBancosDisponiveis] = useState<string[]>(BANCOS_PERFIL);
  useEffect(() => {
    if (!cad.baixaAlvo) return;
    const controller = new AbortController();
    fetch("/api/admin/clientes/opcoes-venda", { signal: controller.signal, cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Catálogo de bancos indisponível");
        return res.json();
      })
      .then((dados) => {
        if (!controller.signal.aborted) setBancosDisponiveis(unirOpcoesVenda(BANCOS_PERFIL, dados.bancos ?? []));
      })
      .catch(() => { /* Conserva os bancos padrão e permite digitar qualquer outro. */ });
    return () => controller.abort();
  }, [cad.baixaAlvo?.id]);
  if (!cad.baixaAlvo) return null;
  return <Shell titulo={`Registrar pagamento · parcela ${cad.baixaAlvo.numero_parcela}/${cad.baixaAlvo.total_parcelas || cad.boletos.length}`} onClose={() => { if (!cad.salvandoBaixa) cad.setBaixaAlvo(null); }}>
      <form onSubmit={async (e) => { e.preventDefault(); await cad.confirmarBaixaManual(); }}>
        <div className={styles.modalGrid}>
          <Box label="Valor original" value={formatCurrency(cad.baixaAlvo.valor)} />
          <Field label="Data do pagamento" id="bx-data"><input id="bx-data" className={styles.input} type="date" value={cad.baixaData} onChange={(e) => cad.alterarBaixaData(e.target.value)} /></Field>
          <Field label="Forma de pagamento" id="bx-forma"><select id="bx-forma" className={styles.input} value={cad.baixaForma} onChange={(e) => cad.setBaixaForma(e.target.value)}>{FORMAS_BAIXA.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          <Field label="Instituição / banco" id="bx-banco"><input id="bx-banco" list="bx-bancos-cadastrados" className={styles.input} value={cad.baixaBanco} onChange={(e) => cad.setBaixaBanco(e.target.value)} placeholder="Selecione ou digite o banco" /><datalist id="bx-bancos-cadastrados">{unirOpcoesVenda(bancosDisponiveis, [cad.baixaBanco]).map((nome) => <option key={nome} value={nome} />)}</datalist></Field>
          <Field label="Juros" id="bx-juros"><input id="bx-juros" className={styles.input} inputMode="decimal" value={cad.baixaJuros} onChange={(e) => cad.setBaixaJuros(e.target.value)} /></Field>
          <Field label="Multa" id="bx-multa"><input id="bx-multa" className={styles.input} inputMode="decimal" value={cad.baixaMulta} onChange={(e) => cad.setBaixaMulta(e.target.value)} /></Field>
          <Field label="Observação" id="bx-obs" wide><textarea id="bx-obs" className={styles.input} rows={2} value={cad.baixaObs} onChange={(e) => cad.setBaixaObs(e.target.value)} /></Field>
          <Field label="Comprovante (opcional)" id="bx-arq" wide>
            <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => {
              e.preventDefault();
              const arquivo = e.dataTransfer.files?.[0];
              if (!arquivo) return;
              if (!/\.(pdf|jpe?g|png|webp)$/i.test(arquivo.name)) {
                toast.error("Selecione um comprovante PDF ou imagem JPG, PNG ou WEBP.");
                return;
              }
              cad.setBaixaArquivo(arquivo);
            }}>
              <input id="bx-arq" className={styles.input} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(e) => cad.setBaixaArquivo(e.target.files?.[0] ?? null)} />
              <p className={styles.muted}>{cad.baixaArquivo ? `Selecionado: ${cad.baixaArquivo.name}` : "Também é possível arrastar o comprovante para esta área se o seletor do Windows travar."}</p>
            </div>
          </Field>
        </div>
        <p className={styles.muted}>O total é validado e recalculado no servidor.</p>
        <Acoes busy={cad.salvandoBaixa} rotulo="Confirmar pagamento" onCancel={() => cad.setBaixaAlvo(null)} />
      </form>
    </Shell>;
}

function pillClass(s: ParcelaStatus) { return s === "paid" ? styles.pPaid : s === "pending" ? styles.pPending : s === "overdue" ? styles.pOverdue : s === "review" ? styles.pReview : s === "rejected" ? styles.pRejected : styles.pSuspended; }

/** Modal interno do drawer (camada absoluta sobre o drawer, ESC em captura). */
export function Shell({ titulo, onClose, children }: { titulo: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    document.addEventListener("keydown", esc, true);
    return () => document.removeEventListener("keydown", esc, true);
  }, [onClose]);
  return <div className={styles.modalLayer} role="dialog" aria-modal="true" aria-label={titulo} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className={styles.modal}>
      <div className={styles.modalHead}><div role="heading" aria-level={4} className={styles.modalTitle}>{titulo}</div><button className={styles.iconBtn} type="button" onClick={onClose} aria-label="Fechar"><DrawerIcon name="close" /></button></div>
      <div className={styles.modalBody}>{children}</div>
    </div>
  </div>;
}
function Kpi({ label, value, sub, cls }: { label: string; value: string; sub?: string; cls?: string }) { return <div className={styles.kpi}><span className={styles.kpiLabel}>{label}</span><strong className={`${styles.kpiValue} ${cls ?? ""}`}>{value}</strong>{sub ? <span className={styles.kpiSub}>{sub}</span> : null}</div>; }
function Info({ label, value, wide }: { label: string; value: string; wide?: boolean }) { return <div className={wide ? styles.span2 : undefined}><span className={styles.label}>{label}</span><div className={styles.value}>{value || "—"}</div></div>; }
function Box({ label, value }: { label: string; value: string }) { return <div className={styles.modalValue}><b>{label}</b>{value}</div>; }
function Field({ label, id, wide, children }: { label: string; id?: string; wide?: boolean; children: ReactNode }) { return <div className={`${styles.field} ${wide ? styles.span2 : ""}`}><label htmlFor={id}>{label}</label>{children}</div>; }
function Acoes({ busy, rotulo, onCancel }: { busy: boolean; rotulo: string; onCancel: () => void }) { return <div className={styles.modalActions}><button className={`${styles.modalBtn} ${styles.secondary}`} type="button" onClick={onCancel}>Cancelar</button><button className={`${styles.modalBtn} ${styles.primary}`} type="submit" disabled={busy} aria-busy={busy}>{busy ? "Salvando..." : rotulo}</button></div>; }
