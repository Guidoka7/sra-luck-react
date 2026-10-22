import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ETAPAS_OPERACIONAIS, impactoMudancaEtapa, rotuloEtapaOperacional, type EtapaOperacional } from "@/lib/etapaOperacional";
import { PREVIAS_CLIENTE_FLUXO, type FluxoReal } from "@/lib/fluxoEtapa";
import { agendaDoFluxo, NOMES_PENDENCIA, pendenciasParaFluxo, type PendenciaFluxo } from "@/lib/revisaoGuiadaFluxo";
import { diagnosticarMovimentacao } from "@/lib/diagnosticoMovimentacao";
import { formatarTaxa, formatarValor, validarLevantamento, normalizarFormas } from "./levantamento";
import { hojeSaoPaulo } from "@/lib/dataCivil";
import { centralApi, FORMAS_CUSTEIO, HORARIOS_CIRURGIA, HORARIOS_TERMOS, type FormaCusteio, type RequisitosJornada } from "./api";
import type { AgendaCirurgiaResponse, AgendaTermosResponse, CartaoCliente, EstagioDrawer } from "./types";
import { V46Modal } from "./V46Modal";

type Opcao = { id:FluxoReal; etapa:string; titulo:string; resumo:string; proximo:string; bloqueio:string|null };
type ModoAgenda = "auto" | "mostrar" | "ocultar";
type ModoTermos = "agendar" | "historico";
const card: React.CSSProperties = { background:"#FFF",border:"1px solid #E8DDE0",borderRadius:14,padding:13 };
const small: React.CSSProperties = { fontSize:11,lineHeight:1.55,color:"#746267" };
const label: React.CSSProperties = { fontSize:11,fontWeight:700,color:"#6A4850" };
const field: React.CSSProperties = { width:"100%",padding:"9px 11px",border:"1px solid #E6D6DA",borderRadius:10,background:"#FFF",fontSize:12,color:"#45383E" };
const choice: React.CSSProperties = { border:"1px solid #E8D9DC",borderRadius:10,padding:"9px 11px",background:"#FFF",fontSize:11,color:"#672C3A",fontWeight:650 };
const hojeISO = () => hojeSaoPaulo();
const proximoMes = (mes:string,delta:number) => {const [a,m]=mes.split("-").map(Number); const d=new Date(Date.UTC(a,m-1+delta,1));return d.toISOString().slice(0,7);};

export function EtapaOperacionalModal({cliente,etapaAtual,onClose,onDone,painelParcelas}:{
  cliente:CartaoCliente;etapaAtual:EstagioDrawer;onClose:()=>void;onDone:()=>Promise<void>|void;
  /** O mesmo financeiro real do drawer: baixa e conferência usam seus controles existentes. */
  painelParcelas?:ReactNode;
}) {
  const [destino,setDestino]=useState<EtapaOperacional|null>(cliente.etapaOperacional?.etapa??null);
  const [fluxo,setFluxo]=useState<FluxoReal|null>(cliente.etapaOperacional?.fluxo??null);
  const [opcoes,setOpcoes]=useState<Opcao[]>([]);
  const [req,setReq]=useState<RequisitosJornada|null>(null);
  const [carregando,setCarregando]=useState(true);
  const [erro,setErro]=useState<string|null>(null);
  const [avisosConfirmacao,setAvisosConfirmacao]=useState<string[]>([]);
  const [passo,setPasso]=useState<0|1|2|3>(0);
  const [motivo,setMotivo]=useState("");
  const [concordou,setConcordou]=useState(false);
  const [acao,setAcao]=useState<string|null>(null);
  const [agendaModo,setAgendaModo]=useState<ModoAgenda>(cliente.etapaOperacional?.exibicaoAgenda??"auto");
  const [pendenciaAberta,setPendenciaAberta]=useState<PendenciaFluxo|null>(null);
  const [abrirParcelas,setAbrirParcelas]=useState(false);
  const [abrirConferencia,setAbrirConferencia]=useState(false);
  const [saldo,setSaldo]=useState("");
  const [taxa,setTaxa]=useState("");
  const [formas,setFormas]=useState<FormaCusteio[]>([]);
  const [formaEscolhida,setFormaEscolhida]=useState<FormaCusteio>("pix");
  const [referenciaCusteio,setReferenciaCusteio]=useState("");
  const [referenciaPagamento,setReferenciaPagamento]=useState("");
  const [quitacaoVerificada,setQuitacaoVerificada]=useState(false);
  const [previsao,setPrevisao]=useState("");
  const [evidenciaHistoricaConfirmada,setEvidenciaHistoricaConfirmada]=useState(false);
  const [comparecimentoCertificado,setComparecimentoCertificado]=useState(false);
  const [modoTermos,setModoTermos]=useState<ModoTermos>("agendar");
  const [assinaturaHistorica,setAssinaturaHistorica]=useState("");
  const [horaHistorica,setHoraHistorica]=useState("09:00");
  const [referenciaHistorica,setReferenciaHistorica]=useState("");
  const [mesAgenda,setMesAgenda]=useState(hojeISO().slice(0,7));
  const [calendario,setCalendario]=useState<AgendaTermosResponse["calendario"]|AgendaCirurgiaResponse["calendario"]>([]);
  const [erroAgenda,setErroAgenda]=useState<string|null>(null);
  const [configAgendaPendente,setConfigAgendaPendente]=useState(false);
  const [dataAgenda,setDataAgenda]=useState("");
  const [horario,setHorario]=useState("");
  const [agendaTipoEmTela,setAgendaTipoEmTela]=useState<"termos"|"cirurgia"|null>(null);

  const restaurar=destino===null && Boolean(cliente.etapaOperacional);
  const opcao=opcoes.find(o=>o.id===fluxo&&o.etapa===destino);
  const previa=opcao?PREVIAS_CLIENTE_FLUXO[opcao.id]:null;
  const pendencias=fluxo&&req?pendenciasParaFluxo(fluxo,req):[];
  const faltam=pendencias.filter(x=>!x.concluida);
  const situacao=fluxo&&req?agendaDoFluxo(fluxo,req):null;
  const atualIgual=!restaurar && cliente.etapaOperacional?.etapa===destino
    && cliente.etapaOperacional?.fluxo===fluxo
    && (cliente.etapaOperacional?.exibicaoAgenda??"auto")===agendaModo;
  const diagnostico = diagnosticarMovimentacao({
    restaurar, destino, fluxo, motivo, dados:req, semMudanca:atualIgual,
  });
  const podeConfirmar = diagnostico.podeContinuar && (restaurar || Boolean(opcao)); 
  // Se os preenchimentos fizeram a cliente avançar, sugerir também fluxos
  // de outras etapas já elegíveis, sem transferi-la automaticamente.
  const ordemEtapas = ETAPAS_OPERACIONAIS.map(e=>e.id);
  const alternativas = restaurar ? [] : opcoes
    .filter(o=>o.id!==fluxo && !o.bloqueio)
    .sort((a,b)=>{
      const etapaA=a.etapa===destino?0:1;
      const etapaB=b.etapa===destino?0:1;
      if(etapaA!==etapaB)return etapaA-etapaB;
      const referencia=ordemEtapas.indexOf(destino as EtapaOperacional);
      const distA=Math.abs(ordemEtapas.indexOf(a.etapa as EtapaOperacional)-referencia);
      const distB=Math.abs(ordemEtapas.indexOf(b.etapa as EtapaOperacional)-referencia);
      return distA-distB;
    }).slice(0,4);
  const impacto=destino?impactoMudancaEtapa(etapaAtual,destino,{
    dataTermos:cliente.dataTermos,dataCirurgia:cliente.dataCirurgia,
    quitacaoStatus:cliente.quitacaoStatus,processoConcluidoEm:cliente.processoConcluidoEm,
  }):null;
  const tipoCalendario=pendencias.some(p=>p.id==="termos"&&!p.concluida)?"termos":
    pendencias.some(p=>p.id==="cirurgia"&&!p.concluida)?"cirurgia":null;
  const diaSelecionado=calendario.find(d=>d.data===dataAgenda);
  const horariosLivres=agendaTipoEmTela==="termos"
    ? (diaSelecionado?.horariosLiberados??[]).filter(h=>(diaSelecionado?.horariosOcupados?.[h]??0)===0)
    : HORARIOS_CIRURGIA;
  const bloqueado=Boolean(acao)||carregando;

  async function carregar(atualizarCampos=false) {
    setCarregando(true);setErro(null);
    try {
      const dados=await centralApi.opcoesDirecionamento(cliente.id);
      setOpcoes(dados.opcoes);setReq(dados.requisitos);setAvisosConfirmacao([]);
      if(fluxo) {
        setPendenciaAberta(pendenciasParaFluxo(fluxo,dados.requisitos).find(p=>!p.concluida)?.id??null);
      }
      if(atualizarCampos) {
        setSaldo(formatarValor(dados.requisitos.saldoRestante));
        setTaxa(formatarTaxa(dados.requisitos.taxaCartao));
        setFormas(normalizarFormas(dados.requisitos.formasCusteio));
        setPrevisao(dados.requisitos.previsaoCirurgia??"");
        const primeira=normalizarFormas(dados.requisitos.formasCusteio)[0];
        if(primeira)setFormaEscolhida(primeira);
      }
    } catch(e) {
      setErro(e instanceof Error?e.message:"Não foi possível conferir as informações da cliente.");
    } finally {setCarregando(false);}
  }

  useEffect(()=>{
    let vivo=true;
    void centralApi.opcoesDirecionamento(cliente.id).then(d=>{
      if(!vivo)return;
      setOpcoes(d.opcoes);setReq(d.requisitos);
      setSaldo(formatarValor(d.requisitos.saldoRestante));setTaxa(formatarTaxa(d.requisitos.taxaCartao));
      setFormas(normalizarFormas(d.requisitos.formasCusteio));
      setPrevisao(d.requisitos.previsaoCirurgia??"");
      const primeira=normalizarFormas(d.requisitos.formasCusteio)[0];if(primeira)setFormaEscolhida(primeira);
    }).catch(e=>{if(vivo)setErro(e instanceof Error?e.message:"Falha na consulta da jornada.");})
      .finally(()=>{if(vivo)setCarregando(false);});
    return ()=>{vivo=false;};
  },[cliente.id]);

  useEffect(()=>{
    if(passo!==2||!tipoCalendario)return;
    let vivo=true;
    setCalendario([]);setErroAgenda(null);setDataAgenda("");setHorario("");
    setAgendaTipoEmTela(tipoCalendario);
    const ano=Number(mesAgenda.slice(0,4)),mes=Number(mesAgenda.slice(5,7));
    const busca=tipoCalendario==="termos"?centralApi.agendaTermos(ano,mes):centralApi.agendaCirurgia(ano,mes);
    void busca.then(d=>{
      if(!vivo)return;
      setCalendario(d.calendario);
      setConfigAgendaPendente("configuracaoHorariosPendente" in d && d.configuracaoHorariosPendente===true);
    }).catch(e=>{if(vivo)setErroAgenda(e instanceof Error?e.message:"Não foi possível carregar a agenda.");});
    return ()=>{vivo=false;};
  },[passo,tipoCalendario,mesAgenda,cliente.id]);

  async function executar(id:string,fn:()=>Promise<unknown>,sucesso:string) {
    if(bloqueado)return;
    setAcao(id);
    try{
      await fn();
      toast.success(sucesso);
      await carregar();
      setConcordou(false);
      setAvisosConfirmacao([]);
    }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível registrar a informação.");}
    finally{setAcao(null);}
  }

  /** A checagem mais recente sempre vem do banco, nunca só da seleção local. */
  async function avancar() {
    if(bloqueado)return;
    setAvisosConfirmacao([]);
    if(passo===0) {
      if(!destino&&!restaurar) { setAvisosConfirmacao(["Escolha uma etapa para continuar."]); return; }
      setPasso(1);return;
    }
    if(passo===1) {
      if(!restaurar&&!opcao) {
        setAvisosConfirmacao(["Selecione um dos processos disponíveis para a etapa escolhida."]); return;
      }
      setPendenciaAberta(pendencias.find(p=>!p.concluida)?.id??null);
      setPasso(2);return;
    }
    if(passo===2) {
      if(erro){setAvisosConfirmacao([erro]);return;}
      setAcao("verificar");
      try {
        const dados=await centralApi.opcoesDirecionamento(cliente.id);
        setOpcoes(dados.opcoes);setReq(dados.requisitos);
        const verificacao=diagnosticarMovimentacao({
          restaurar,destino,fluxo,motivo,dados:dados.requisitos,semMudanca:atualIgual,
        });
        const existe = restaurar || dados.opcoes.some(o=>o.id===fluxo && o.etapa===destino);
        if(!verificacao.podeContinuar||!existe){
          setAvisosConfirmacao(!existe
            ? ["Este processo não está disponível para a etapa escolhida. Selecione outro fluxo."]
            : verificacao.motivos);
          setPendenciaAberta(verificacao.pendencias[0]?.id??null);
          return;
        }
        setConcordou(false);
        setPasso(3);
      }catch(e){
        setAvisosConfirmacao([e instanceof Error?e.message:"Não foi possível conferir os requisitos atualizados."]);
      }finally{setAcao(null);}
      return;
    }
    if(!concordou) {
      setAvisosConfirmacao(["Marque a confirmação de conferência dos dados antes de aplicar o fluxo."]);
      return;
    }
    await concluir();
  }

  async function concluir() {
    if(bloqueado)return;
    if(!concordou) {
      setAvisosConfirmacao(["Confirme a conferência dos documentos e registros antes de aplicar."]);
      return;
    }
    if(!podeConfirmar) {
      setAvisosConfirmacao(diagnostico.motivos.length ? diagnostico.motivos : ["Revise a etapa e o processo selecionados."]);
      setPasso(2);
      return;
    }
    setAvisosConfirmacao([]);
    setAcao("confirmar");
    let salvo=false;
    try{
      // Backend valida novamente a sessão, permissões, dados e controle de versão.
      const resultado=await centralApi.direcionarEtapa(cliente.id,destino,restaurar?null:fluxo,motivo.trim(),
        cliente.etapaOperacional?.registroId??null,agendaModo);
      if(resultado?.ok!==true)throw new Error("O servidor não confirmou a gravação. Verifique o cadastro antes de tentar novamente.");
      salvo=true;
      toast.success(restaurar?"Fluxo automático restaurado.":"Processo da cliente atualizado com sucesso.");
      onClose();
    }catch(e){
      const mensagem=e instanceof Error?e.message:"Não foi possível salvar o processo.";
      setAvisosConfirmacao([mensagem]);
      toast.error(mensagem);
      // Falha de escrita não apaga os dados preenchidos, nem fecha a janela.
    }finally{setAcao(null);}
    if(salvo) {
      try{await onDone();}
      catch{toast.warning("A alteração foi salva, mas o painel não atualizou. Reabra a ficha para consultar os dados.");}
    }
  }

  async function confirmarLevantamento() {
    const validado=validarLevantamento({saldo,taxa,formas});
    if("erro" in validado){toast.error(validado.erro);return;}
    await executar("levantamento",()=>centralApi.concluirLevantamento(cliente.id,validado.payload),
      "Levantamento validado no financeiro.");
  }
  function alternarForma(f:FormaCusteio) {
    setFormas(atual=>atual.includes(f)?atual.filter(x=>x!==f):[...atual,f]);
  }
  async function registrarTermos() {
    if(modoTermos==="historico"){
      if(!evidenciaHistoricaConfirmada||referenciaHistorica.trim().length<12||!assinaturaHistorica||!previsao){
        toast.warning("Confira a data real, a previsão e a referência do documento assinado.");return;
      }
      await executar("historico",()=>centralApi.registrarAssinaturaHistorica(
        cliente.id,assinaturaHistorica,horaHistorica,previsao,referenciaHistorica.trim()
      ),"Assinatura histórica vinculada ao processo; quitação continua pendente.");
      return;
    }
    const d=calendario.find(x=>x.data===dataAgenda);
    if(!d||!horariosLivres.includes(horario)) {toast.warning("Escolha uma data e horário realmente liberados.");return;}
    await executar("agendar-termos",()=>centralApi.agendarTermosJornada(cliente.id,d.id,horario),
      "Assinatura dos termos agendada.");
  }

  function actionButton(texto:string,acaoId:string,fn:()=>Promise<void>,disabled=false) {
    return <button type="button" className="primary-btn" style={{fontSize:11,marginTop:9}}
      disabled={bloqueado||disabled} onClick={()=>void fn()}>
      {acao===acaoId?"Salvando…":texto}
    </button>;
  }
  function caixaPendente(id:PendenciaFluxo,titulo:string,concluida:boolean,children:ReactNode) {
    const aberto=pendenciaAberta===id;
    return <section key={id} style={{...card,padding:0}} aria-label={titulo}>
      <button type="button" aria-expanded={aberto} onClick={()=>setPendenciaAberta(aberto?null:id)}
        style={{width:"100%",background:"transparent",border:0,padding:"12px 13px",
          display:"flex",justifyContent:"space-between",gap:10,alignItems:"center",textAlign:"left",cursor:"pointer"}}>
        <strong style={{fontSize:12,color:"#6B2537"}}>{titulo}</strong>
        <span style={{display:"flex",gap:8,alignItems:"center",flexShrink:0,
          color:concluida?"#3C7B55":"#986A24",fontSize:9,fontWeight:800}}>
          {concluida?"REGISTRADO":"A CONFERIR"} <span aria-hidden="true">{aberto?"⌃":"⌄"}</span>
        </span>
      </button>
      {aberto&&<div style={{padding:"0 13px 13px",borderTop:"1px solid #F1E8EA"}}>{children}</div>}
    </section>;
  }

  function renderPendencia(id:PendenciaFluxo,concluida:boolean):ReactNode {
    switch(id){
      case "parcelas":
        return <><p style={small}>{req?.parcelasPagas??0} de {req?.parcelasNecessarias??0} parcelas necessárias já confirmadas. Nenhuma parcela pode ser dada como paga por uma mudança de etapa.</p>
          <button type="button" style={{...choice,marginTop:8}} onClick={()=>setAbrirParcelas(x=>!x)}>
            {abrirParcelas?"Ocultar conferência":"Conferir parcelas e comprovantes"}
          </button>
          {abrirParcelas && <div style={{maxHeight:330,overflow:"auto",marginTop:12,padding:8,border:"1px solid #EEE3E5",borderRadius:10}}>
            {painelParcelas??<p style={small}>Utilize a aba Financeiro para confirmar parcelas em aberto.</p>}
            <button type="button" style={{...choice,marginTop:9}} onClick={()=>void carregar()}>
              Atualizar situação após a conferência
            </button>
          </div>}
        </>;
      case "solicitacao":
        return <><p style={small}>A solicitação inicia formalmente o levantamento. O banco exige o percentual mínimo já confirmado.</p>
          {!concluida&&actionButton("Registrar solicitação financeira","solicitacao",
            ()=>executar("solicitacao",()=>centralApi.registrarSolicitacaoFinanceira(cliente.id),"Solicitação financeira registrada."),
            (req?.parcelasPagas??0)<(req?.parcelasNecessarias??0))}
        </>;
      case "levantamento":
        return <><p style={small}>Confira saldo restante e formas autorizadas. Os dados serão salvos pelo mesmo endpoint do levantamento financeiro.</p>
          <button type="button" style={{...choice,marginTop:8}} onClick={()=>setAbrirConferencia(x=>!x)}>
            {abrirConferencia?"Fechar conferência":concluida?"Revisar levantamento existente":"Preencher levantamento"}
          </button>
          {abrirConferencia&&<div style={{display:"grid",gap:10,marginTop:12}}>
            <label style={label}>Saldo restante conferido (R$)<input style={field} value={saldo} inputMode="decimal"
              onChange={e=>setSaldo(e.target.value)} placeholder="0,00"/></label>
            <div style={{display:"grid",gap:5}}><span style={label}>Formas de pagamento autorizadas</span>
              <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>{FORMAS_CUSTEIO.map(o=>
                <label key={o.value} style={{...choice,cursor:"pointer"}}>
                  <input type="checkbox" checked={formas.includes(o.value)} onChange={()=>alternarForma(o.value)}/> {o.label}
                </label>)}</div>
            </div>
            {formas.includes("cartao")&&<label style={label}>Taxa de cartão (%)<input style={field} value={taxa} onChange={e=>setTaxa(e.target.value)} inputMode="decimal"/></label>}
            <p style={small}>A aprovação exige conferência efetiva das parcelas, do saldo e dos termos comerciais do contrato.</p>
            {actionButton("Confirmar levantamento no Financeiro","levantamento",confirmarLevantamento)}
          </div>}
        </>;
      case "custeio":
        return <><p style={small}>Selecione o meio de quitação realmente escolhido. Registrar a forma não significa que o pagamento já tenha ocorrido.</p>
          {!concluida&&<div style={{display:"grid",gap:9,marginTop:8}}>
            <label style={label}>Forma escolhida<select style={field} value={formaEscolhida} onChange={e=>setFormaEscolhida(e.target.value as FormaCusteio)}>
              {FORMAS_CUSTEIO.map(o=><option key={o.value} value={o.value} disabled={!req?.formasCusteio.includes(o.value)}>{o.label}</option>)}
            </select></label>
            <label style={label}>Referência verificável da escolha<input style={field} value={referenciaCusteio}
              placeholder="Atendimento, acordo ou comprovante de escolha" onChange={e=>setReferenciaCusteio(e.target.value)} maxLength={250}/></label>
            {actionButton("Vincular escolha de quitação","custeio",()=>executar("custeio",
              ()=>centralApi.registrarCusteioJornada(cliente.id,formaEscolhida,referenciaCusteio.trim()),
              "Forma de quitação vinculada."),referenciaCusteio.trim().length<8||!req?.formasCusteio.includes(formaEscolhida))}
          </div>}
        </>;
      case "termos":
        return <><p style={small}>Uma assinatura passada exige prova documental. Uma assinatura futura exige horário publicado pelo Admin e vaga livre.</p>
          {!concluida&&<div style={{display:"grid",gap:10,marginTop:9}}>
            <div style={{display:"flex",gap:7,flexWrap:"wrap"}}>
              <button type="button" style={{...choice,background:modoTermos==="agendar"?"#F7E8EC":"#FFF"}} onClick={()=>setModoTermos("agendar")}>Agendar nova assinatura</button>
              <button type="button" style={{...choice,background:modoTermos==="historico"?"#F7E8EC":"#FFF"}} onClick={()=>setModoTermos("historico")}>Registrar assinatura já realizada</button>
            </div>
            {modoTermos==="historico"?<>
              <label style={label}>Data real da assinatura<input type="date" style={field} max={hojeISO()} value={assinaturaHistorica} onChange={e=>setAssinaturaHistorica(e.target.value)}/></label>
              <label style={label}>Horário da assinatura<select style={field} value={horaHistorica} onChange={e=>setHoraHistorica(e.target.value)}>
                {HORARIOS_TERMOS.map(h=><option key={h} value={h}>{h}</option>)}</select></label>
              <label style={label}>Previsão cirúrgica (requer confirmação)<input type="date" min={hojeISO()} style={field} value={previsao} onChange={e=>setPrevisao(e.target.value)}/></label>
              <label style={label}>Referência do termo assinado<input style={field} value={referenciaHistorica}
                placeholder="Número do documento / arquivo verificado" onChange={e=>setReferenciaHistorica(e.target.value)} maxLength={300}/></label>
              <label style={{...small,display:"flex",gap:8,alignItems:"flex-start"}}>
                <input type="checkbox" checked={evidenciaHistoricaConfirmada} onChange={e=>setEvidenciaHistoricaConfirmada(e.target.checked)}/>
                Certifico que os termos foram realmente assinados na data informada e conferi o documento correspondente. O pagamento não será marcado como quitado.
              </label>
              {actionButton("Vincular assinatura histórica","historico",registrarTermos,
                !evidenciaHistoricaConfirmada||referenciaHistorica.trim().length<12||!assinaturaHistorica||!previsao)}
              <p style={{...small,color:"#9A6B24"}}>Informe a data real da assinatura e a referência do termo conferido. O pagamento do saldo restante é validado separadamente pelo Financeiro.</p>
            </>:<>
              {renderDatas("termos")}
              {actionButton("Confirmar data dos termos","agendar-termos",registrarTermos,
                !dataAgenda||!horario||configAgendaPendente)}
            </>}
          </div>}
        </>;
      case "previsao":
        return <><p style={small}>A previsão é obrigatória antes do comparecimento e reserva o valor da carta no teto financeiro mensal.</p>
          {!concluida&&<div style={{display:"grid",gap:8,marginTop:8}}>
            <label style={label}>Data prevista para cirurgia<input type="date" style={field} min={hojeISO()} value={previsao} onChange={e=>setPrevisao(e.target.value)}/></label>
            {actionButton("Confirmar previsão cirúrgica","previsao",()=>executar("previsao",
              ()=>centralApi.confirmarPrevisao(req!.agendamentoId!,previsao),
              "Previsão registrada com validação do teto mensal."),!req?.agendamentoId||!previsao)}
          </div>}
        </>;
      case "comparecimento":
        return <><p style={small}>Confirma a assinatura efetiva no atendimento existente. Para documentos de outra data, use a opção histórica no cartão de assinatura dos termos.</p>
          {!concluida&&<div style={{marginTop:9}}>
            <label style={{...small,display:"flex",gap:8,alignItems:"flex-start"}}>
              <input type="checkbox" checked={comparecimentoCertificado} onChange={e=>setComparecimentoCertificado(e.target.checked)}/>
              Confirmei presencialmente ou conferi a prova da assinatura real dos termos.
            </label>
            {actionButton("Registrar comparecimento e assinatura","comparecimento",()=>executar("comparecimento",
              ()=>centralApi.registrarComparecimento(req!.agendamentoId!,true),
              "Comparecimento e assinatura confirmados."),!req?.agendamentoId||!req.previsaoConfirmada||!comparecimentoCertificado)}
          </div>}
        </>;
      case "quitacao":
        return <><p style={small}>A quitação somente poderá ser registrada se o recebimento tiver ocorrido. O lançamento usa a conciliação financeira existente e pode dar baixa nas parcelas.</p>
          {!concluida&&<div style={{display:"grid",gap:8,marginTop:8}}>
            <label style={label}>Referência do comprovante / transação<input style={field}
              value={referenciaPagamento} maxLength={250} onChange={e=>setReferenciaPagamento(e.target.value)}
              placeholder="Identificação bancária, comprovante ou recibo"/></label>
            <label style={{...small,display:"flex",gap:8,alignItems:"flex-start"}}>
              <input type="checkbox" checked={quitacaoVerificada} onChange={e=>setQuitacaoVerificada(e.target.checked)}/>
              Conferi o recebimento do saldo restante no Financeiro. Autorizo a conciliação real das parcelas.
            </label>
            <div style={{...small,background:"#FFF7EA",padding:10,borderRadius:10}}>Caso o saldo ainda esteja em aberto, mantenha esta pendência sem confirmar. A agenda cirúrgica continuará bloqueada.</div>
            {actionButton("Confirmar quitação efetivamente recebida","quitacao",
              ()=>executar("quitacao",()=>centralApi.registrarQuitacao(req!.agendamentoId!,true,referenciaPagamento.trim()),
                "Quitação registrada pelo Financeiro."),!quitacaoVerificada||!req?.agendamentoId||referenciaPagamento.trim().length<10)}
          </div>}
        </>;
      case "liberacao_cirurgica":
        return <><p style={small}>A liberação exige assinatura e quitação reais. Use a operação de liberação existente; a agenda não é liberada por escolha visual.</p>
          {!concluida&&actionButton("Validar e liberar agenda cirúrgica","liberacao-cirurgica",
            ()=>executar("liberacao-cirurgica",()=>centralApi.liberarAgendaCirurgicaAgora(req!.agendamentoId!),
              "Agenda cirúrgica liberada após validação."),!req?.agendamentoId||!req.assinaturaConfirmada||!req.quitacaoConfirmada)}
        </>;
      case "cirurgia":
        return <><p style={small}>Para marcar a cirurgia, escolha data e horário reais no calendário administrativo. A reserva respeita a capacidade e o teto mensal.</p>
          {!concluida&&<div style={{display:"grid",gap:9,marginTop:8}}>
            {renderDatas("cirurgia")}
            {actionButton("Registrar data cirúrgica","cirurgia",
              ()=>executar("cirurgia",()=>centralApi.agendarDataCirurgia(cliente.id,dataAgenda,horario),"Cirurgia registrada."),
              !dataAgenda||!horario||!req?.agendaCirurgicaLiberada)}
          </div>}
        </>;
    }
  }

  function renderDatas(tipo:"termos"|"cirurgia") {
    return <div style={{display:"grid",gap:9}}>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:7}}>
        <span style={label}>{tipo==="termos"?"Datas de assinatura liberadas":"Datas cirúrgicas liberadas"}</span>
        <div style={{display:"flex",gap:6,alignItems:"center"}}>
          <button style={choice} type="button" onClick={()=>setMesAgenda(x=>proximoMes(x,-1))}>‹</button>
          <span style={{fontSize:11,fontWeight:700,color:"#7B2638"}}>{mesAgenda}</span>
          <button style={choice} type="button" onClick={()=>setMesAgenda(x=>proximoMes(x,1))}>›</button>
        </div>
      </div>
      {erroAgenda&&<p role="alert" style={{...small,color:"#B3342E"}}>{erroAgenda}</p>}
      {configAgendaPendente&&tipo==="termos"&&<p role="alert" style={{...small,color:"#9A6B24"}}>
        Configuração de horários por data pendente no banco: não é seguro reservar até validar a migração.
      </p>}
      <div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:6}}>
        {calendario.filter(d=>d.data>=hojeISO()&&d.status==="disponivel"&&d.vagasOcupadas<d.vagasTotais)
          .map(d=><button type="button" key={d.id}
            style={{...choice,padding:"10px 4px",background:dataAgenda===d.data?"#F7E8EC":"#FFF",
              borderColor:dataAgenda===d.data?"#82273C":"#E8D9DC"}}
            onClick={()=>{setDataAgenda(d.data);setHorario("");}}>{d.data.slice(8,10)}/{d.data.slice(5,7)}</button>)}
      </div>
      {calendario.filter(d=>d.data>=hojeISO()&&d.status==="disponivel"&&d.vagasOcupadas<d.vagasTotais).length===0
        &&<p style={small}>Não há datas com vagas disponíveis neste mês. Consulte outro mês ou libere datas no painel de agendas.</p>}
      {dataAgenda&&<div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:6}}>
        {horariosLivres.filter(h=>dataAgenda!==hojeISO()||h>new Intl.DateTimeFormat("en-GB",
            {timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date()))
          .map(h=><button type="button" key={h} style={{...choice,
            background:horario===h?"#F7E8EC":"#FFF",borderColor:horario===h?"#82273C":"#E8D9DC"}}
            onClick={()=>setHorario(h)}>{h}</button>)}
      </div>}
    </div>;
  }

  return <V46Modal titulo={["Escolher etapa","Selecionar processo real","Revisar pendências do processo","Confirmar liberação"][passo]}
    subtitulo={cliente.nome} onClose={onClose} bloqueado={bloqueado} className="sl-mover-etapa-modal"
    footer={<div style={{display:"flex",gap:8,flexWrap:"wrap",justifyContent:"flex-end",width:"100%"}}>
      {avisosConfirmacao.length>0&&<div role="alert" style={{flexBasis:"100%",maxHeight:94,overflowY:"auto",
        background:"#FFF2EB",border:"1px solid #E5B9A1",borderRadius:10,padding:"8px 10px",color:"#8C3D28",
        fontSize:11,lineHeight:1.55}}>
        <strong>Confira antes de continuar</strong>
        {avisosConfirmacao.map((aviso,i)=><div key={i}>• {aviso}</div>)}
      </div>}
      <button type="button" className="secondary-btn" disabled={bloqueado}
        onClick={()=>{setAvisosConfirmacao([]);if(passo===0)onClose();else setPasso((passo-1) as 0|1|2|3);}}>
        {passo===0?"Cancelar":"Voltar"}
      </button>
      <button type="button" className="primary-btn" disabled={bloqueado}
        aria-busy={acao==="confirmar"||acao==="verificar"}
        onClick={()=>void avancar()}>
        {acao==="confirmar"?"Confirmando…":acao==="verificar"?"Conferindo…":passo===3?"Confirmar e aplicar fluxo":passo===2?"Conferir e continuar":"Continuar"}
      </button>
    </div>}>
    <div style={{display:"grid",gap:13}}>
      <div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:5}}>
        {["Etapa","Fluxo","Pendências","Confirmar"].map((n,i)=>
          <div key={n} style={{padding:"8px 2px",fontSize:9,fontWeight:passo===i?800:500,textAlign:"center",
            borderBottom:"3px solid "+(i<=passo?"#852D40":"#ECE0E2"),
            color:i<=passo?"#852D40":"#918084"}}>{n}</div>)}
      </div>
      <div style={{background:"#FAF3F4",borderRadius:13,padding:12,color:"#7D293B"}}>
        <span style={{fontSize:9,fontWeight:800,color:"#A18189"}}>JORNADA DA CLIENTE</span>
        <strong style={{display:"block",fontSize:13,marginTop:3}}>
          {rotuloEtapaOperacional(etapaAtual)} {destino && destino!==etapaAtual?"→ "+rotuloEtapaOperacional(destino):""}
        </strong>
        <p style={{...small,marginTop:5}}>Todos os dados de contrato, parcelas, assinaturas e cirurgias já registrados continuam preservados.</p>
      </div>
      {erro&&<p role="alert" style={{color:"#A42D3E",fontSize:12}}>{erro}</p>}
      {carregando&&<p role="status" style={small}>Conferindo os fatos registrados no Financeiro e nas Agendas…</p>}
      {!carregando&&!erro&&passo===0&&<div role="radiogroup" aria-label="Etapa para direcionamento" style={{display:"grid",gap:7}}>
        {ETAPAS_OPERACIONAIS.map((e,i)=><button type="button" key={e.id} role="radio"
          aria-checked={destino===e.id} style={{...choice,display:"flex",alignItems:"center",gap:11,
            textAlign:"left",background:destino===e.id?"#F9ECEF":"#FFF"}}
          onClick={()=>{setDestino(e.id);setFluxo(null);setConcordou(false);setAvisosConfirmacao([]);}}>
          <span style={{fontSize:14,fontWeight:800,color:"#8A3650"}}>{i+1}</span>
          <span><strong style={{display:"block",fontSize:12}}>{e.label}</strong><small style={{...small}}>{e.descricao}</small></span>
        </button>)}
        {cliente.etapaOperacional&&<button type="button" role="radio" aria-checked={restaurar}
          style={choice} onClick={()=>{setDestino(null);setFluxo(null);setAvisosConfirmacao([]);}}>Restaurar fluxo automático original</button>}
      </div>}
      {!carregando&&!erro&&passo===1&&<div style={{display:"grid",gap:9}}>
        {restaurar?<p style={small}>O app seguirá os estados já calculados pelos processos registrados.</p>
          :<><p style={small}>Selecione o ponto de entrada. Mesmo que haja pendências, você poderá revisar e preenchê-las na etapa seguinte.</p>
          <div role="radiogroup" aria-label="Processo real do aplicativo" style={{display:"grid",gap:7}}>
            {opcoes.filter(o=>o.etapa===destino).map(o=><button type="button" role="radio" aria-checked={fluxo===o.id}
              key={o.id} style={{...choice,textAlign:"left",background:fluxo===o.id?"#F9ECEF":"#FFF"}}
              onClick={()=>{setFluxo(o.id);setConcordou(false);setAvisosConfirmacao([]);}}>
              <span style={{display:"flex",justifyContent:"space-between",gap:7}}>
                <strong style={{fontSize:12}}>{o.titulo}</strong>
                <span style={{fontSize:9,color:o.bloqueio?"#AC7828":"#4A825B"}}>{o.bloqueio?"REVISÃO NECESSÁRIA":"DISPONÍVEL"}</span>
              </span>
              <span style={{display:"block",marginTop:5,...small}}>{o.resumo}</span>
            </button>)}
          </div></>}
      </div>}
      {!carregando&&!erro&&passo===2&&<div style={{display:"grid",gap:10}}>
        <div style={{...card,background:"#FFFAF1",borderColor:"#EBDDBD"}}>
          <strong style={{fontSize:12,color:"#816025"}}>Conferência do processo</strong>
          <p style={{...small,marginTop:5}}>Pendências: {faltam.length} · Confirmações existentes: {pendencias.length-faltam.length}. As operações abaixo gravam dados reais; cada gravação é revalidada no banco.</p>
        </div>
        {restaurar?<p style={small}>A restauração não registra novos pagamentos nem assinaturas. Apenas remove o direcionamento manual.</p>:
          pendencias.map(p=>caixaPendente(p.id,NOMES_PENDENCIA[p.id],p.concluida,renderPendencia(p.id,p.concluida)))}
        {fluxo&&situacao&&<section style={{...card,background:"#FCF7F6"}}>
          <strong style={{fontSize:12,color:"#773048"}}>Configuração da agenda da cliente</strong>
          <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8,marginTop:10}}>
            <div style={{background:"#FFF",borderRadius:10,padding:10}}>
              <span style={{...small,display:"block"}}>Agenda referente a</span>
              <strong style={{fontSize:12,color:"#78304B"}}>{situacao.alvo==="cirurgia"?"Cirurgia":"Assinatura dos termos"}</strong>
            </div>
            <div style={{background:"#FFF",borderRadius:10,padding:10}}>
              <span style={{...small,display:"block"}}>Liberação real</span>
              <strong style={{fontSize:12,color:situacao.liberada?"#39764F":"#9A6E27"}}>
                {situacao.liberada?"Liberada":"Bloqueada"}
              </strong>
            </div>
          </div>
          <p style={{...small,marginTop:9}}>{situacao.motivo}</p>
          <div style={{marginTop:11,display:"grid",gap:6}}>
            <span style={label}>Visibilidade no aplicativo</span>
            <div style={{display:"flex",gap:7,flexWrap:"wrap"}}>{([
              ["auto","Conforme fluxo"],["mostrar","Exibir a agenda"],["ocultar","Ocultar a agenda"],
            ] as const).map(([v,n])=><button type="button" key={v}
              style={{...choice,background:agendaModo===v?"#F7E8EC":"#FFF",borderColor:agendaModo===v?"#863148":"#E8D9DC"}}
              onClick={()=>setAgendaModo(v)}>{n}</button>)}</div>
            {agendaModo==="mostrar"&&!situacao.liberada&&
              <p role="status" style={{...small,color:"#9B6E25"}}>A cliente poderá visualizar a seção, mas o calendário ficará bloqueado até a liberação real do processo. Exibir não confirma assinatura ou pagamento.</p>}
            {agendaModo==="ocultar"&&<p style={small}>A seção da agenda será ocultada; os compromissos reais e o histórico serão preservados.</p>}
          </div>
        </section>}
        <label style={{...label,display:"grid",gap:6}}>Justificativa administrativa (somente histórico interno)
          <textarea style={{...field,minHeight:75,resize:"vertical"}} value={motivo} maxLength={500}
            placeholder="Explique o ajuste e a origem das informações conferidas"
            onChange={e=>{setMotivo(e.target.value);setAvisosConfirmacao([]);}}/>
          <span style={small}>{motivo.trim().length}/500 · mínimo 15 caracteres</span>
        </label>
        {!restaurar&&!podeConfirmar&&<div role="status" style={{...card,background:"#FFF9EC",borderColor:"#ECDAB6"}}>
          <strong style={{fontSize:12,color:"#866324"}}>O que falta para confirmar</strong>
          {(diagnostico.motivos.length?diagnostico.motivos:["Selecione um processo compatível com a situação atual."])
            .map((item,i)=><p key={i} style={{...small,marginTop:6,color:"#866324"}}>• {item}</p>)}
          {alternativas.length>0&&<div style={{marginTop:10}}>
            <span style={{...small,display:"block",fontWeight:700}}>Outros processos já compatíveis com os registros atuais:</span>
            <div style={{display:"flex",gap:6,marginTop:6,flexWrap:"wrap"}}>
              {alternativas.map(item=><button key={item.id} type="button" style={choice}
                onClick={()=>{setDestino(item.etapa as EtapaOperacional);setFluxo(item.id);setPendenciaAberta(null);setAvisosConfirmacao([]);setConcordou(false);}}>
                {item.titulo}{item.etapa!==destino ? " · "+rotuloEtapaOperacional(item.etapa) : ""}
              </button>)}
            </div>
          </div>}
        </div>}
      </div>}
      {!carregando&&!erro&&passo===3&&<div style={{display:"grid",gap:10}}>
        <div style={card}>
          <span style={{fontSize:10,fontWeight:800,color:"#A47E86"}}>PRÉVIA DO CONTEÚDO DO APP</span>
          <h3 style={{fontSize:21,fontFamily:"Georgia,serif",color:"#7D2434",margin:"8px 0"}}>
            {restaurar?"Acompanhamento do processo":previa?.titulo}
          </h3>
          <p style={small}>{restaurar?"A cliente seguirá o processo automático.":previa?.texto}</p>
          {previa&&<p style={{...small,marginTop:9,color:"#437653"}}>Componente original: {previa.elemento}</p>}
        </div>
        <div style={{...card,background:"#FCF7F6"}}>
          <strong style={{fontSize:12,color:"#7B2638"}}>Agenda: {situacao?.alvo==="cirurgia"?"cirurgia":"termos"}</strong>
          <p style={small}>{situacao?.liberada?"Liberada pelas condições registradas.":"Bloqueada pelas condições atuais."} Visibilidade: {agendaModo==="mostrar"?"exibida":agendaModo==="ocultar"?"ocultada":"conforme o fluxo"}.</p>
          <p style={{...small,marginTop:5}}>Próximo processo: {opcao?.proximo??"calculado automaticamente pelos registros reais"}</p>
        </div>
        {impacto&&impacto.avisos.length>0&&<div style={{...card,background:"#FFF9EB"}}>
          <strong style={{fontSize:11,color:"#886A2E"}}>Impactos a revisar</strong>
          {impacto.avisos.map((x,i)=><p style={{...small,marginTop:5}} key={i}>• {x}</p>)}
        </div>}
        <label style={{...small,display:"flex",gap:9,alignItems:"flex-start"}}>
          <input type="checkbox" checked={concordou} onChange={e=>{setConcordou(e.target.checked);setAvisosConfirmacao([]);}} />
          Certifico que revisei os registros e as pendências. A cliente verá apenas o processo escolhido, sem aviso administrativo.
        </label>
        {!concordou&&<p style={{...small,color:"#986A24"}}>Para aplicar o fluxo, confirme a revisão acima. O botão informará qualquer outro impedimento.</p>}
      </div>}
    </div>
  </V46Modal>;
}
