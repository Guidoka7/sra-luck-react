import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ETAPAS_OPERACIONAIS, impactoMudancaEtapa, rotuloEtapaOperacional, type EtapaOperacional } from "@/lib/etapaOperacional";
import { PREVIAS_CLIENTE_FLUXO, type FluxoReal } from "@/lib/fluxoEtapa";
import type { CartaoCliente, EstagioDrawer } from "./types";
import { centralApi } from "./api";
import { V46Modal } from "./V46Modal";

type Opcao = {
  id: FluxoReal;
  etapa: string;
  titulo: string;
  resumo: string;
  proximo: string;
  bloqueio: string | null;
};

export function EtapaOperacionalModal({ cliente, etapaAtual, onClose, onDone }: {
  cliente: CartaoCliente;
  etapaAtual: EstagioDrawer;
  onClose: () => void;
  onDone: () => Promise<void> | void;
}) {
  const [destino, setDestino] = useState<EtapaOperacional | null>(cliente.etapaOperacional?.etapa ?? null);
  const [fluxo, setFluxo] = useState<FluxoReal | null>(cliente.etapaOperacional?.fluxo ?? null);
  const [opcoes, setOpcoes] = useState<Opcao[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const [passo, setPasso] = useState<0 | 1 | 2>(0);
  const [concordou, setConcordou] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const calculada = cliente.etapaCalculada ?? etapaAtual;
  const restaurar = destino === null && Boolean(cliente.etapaOperacional);
  const opcao = opcoes.find((o) => o.id === fluxo && o.etapa === destino);
  const previa = opcao ? PREVIAS_CLIENTE_FLUXO[opcao.id] : null;
  const elegivel = restaurar || Boolean(opcao && !opcao.bloqueio);
  const atualIgual = restaurar ? false
    : cliente.etapaOperacional?.etapa === destino && cliente.etapaOperacional?.fluxo === fluxo;
  const motivoValido = motivo.trim().length >= 15 && motivo.trim().length <= 500;
  const impacto = destino ? impactoMudancaEtapa(etapaAtual, destino, {
    dataTermos: cliente.dataTermos,
    dataCirurgia: cliente.dataCirurgia,
    quitacaoStatus: cliente.quitacaoStatus,
    processoConcluidoEm: cliente.processoConcluidoEm,
  }) : null;

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    void centralApi.opcoesDirecionamento(cliente.id).then((r) => {
      if (ativo) setOpcoes(r.opcoes);
    }).catch((e: unknown) => {
      if (ativo) setErro(e instanceof Error ? e.message : "Não foi possível verificar os fluxos.");
    }).finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [cliente.id]);

  async function salvar() {
    if (!concordou || !motivoValido || !elegivel || atualIgual || salvando) return;
    setSalvando(true);
    try {
      await centralApi.direcionarEtapa(cliente.id, destino, restaurar ? null : fluxo, motivo.trim(), cliente.etapaOperacional?.registroId ?? null);
      toast.success(restaurar ? "Fluxo original restaurado." : "Fluxo da cliente definido e registrado.");
      await onDone();
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível aplicar o fluxo.");
      setConcordou(false);
      setPasso(1);
    } finally {
      setSalvando(false);
    }
  }

  return <V46Modal
    titulo={passo === 0 ? "Escolher etapa da jornada" : passo === 1 ? "Selecionar fluxo do aplicativo" : "Confirmar experiência da cliente"}
    subtitulo={cliente.nome}
    onClose={onClose}
    bloqueado={salvando}
    className="sl-mover-etapa-modal"
    footer={<>
      <button type="button" className="secondary-btn" disabled={salvando} onClick={() => passo === 0 ? onClose() : setPasso(passo === 2 ? 1 : 0)}>
        {passo === 0 ? "Cancelar" : "Voltar"}
      </button>
      <button type="button" className="primary-btn"
        disabled={salvando || carregando || Boolean(erro) || (passo === 0 && destino === null && !restaurar)
          || (passo === 1 && (!elegivel || atualIgual || !motivoValido))
          || (passo === 2 && !concordou)}
        onClick={() => passo === 2 ? void salvar() : setPasso(passo === 0 ? 1 : 2)}>
        {salvando ? "Salvando…" : passo === 2 ? "Confirmar fluxo" : passo === 0 ? "Ver fluxos disponíveis" : "Revisar o que será exibido"}
      </button>
    </>}
  >
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", gap: 6 }} aria-label="Progresso da configuração">
        {["Etapa", "Fluxo", "Confirmação"].map((etapa, i) =>
          <div key={etapa} style={{ flex: 1, padding: "8px 5px", borderBottom: `3px solid ${i <= passo ? "#842B40" : "#EBDFE2"}`, fontSize: 10, textAlign: "center", fontWeight: i === passo ? 800 : 500, color: i <= passo ? "#842B40" : "#94838A" }}>{etapa}</div>)}
      </div>
      <div style={{ borderRadius: 13, border: "1px solid #E9D5D9", background: "#FBF5F6", padding: "12px 14px" }}>
        <span style={{ fontSize: 9, fontWeight: 800, letterSpacing: ".1em", color: "#977680" }}>SITUAÇÃO ATUAL</span>
        <strong style={{ display: "block", fontSize: 14, marginTop: 3, color: "#7B2638" }}>{rotuloEtapaOperacional(etapaAtual)}</strong>
        <span style={{ display: "block", fontSize: 10, color: "#866B72", marginTop: 4 }}>Processos financeiros e agendamentos existentes são preservados.</span>
      </div>
      {erro && <div role="alert" style={{ background: "#FFF2F0", color: "#932A31", padding: 12, borderRadius: 12 }}>{erro}</div>}
      {carregando && <div role="status" style={{ color: "#866B72", padding: 16, fontSize: 12 }}>Verificando as opções e confirmações reais da cliente…</div>}
      {!carregando && !erro && passo === 0 && <>
        <p style={{ color: "#675A5D", fontSize: 12, lineHeight: 1.55 }}>Selecione a etapa que deseja retomar. Na próxima tela você decidirá qual processo original ficará visível e disponível no app.</p>
        <div role="radiogroup" aria-label="Etapa do processo" style={{ display: "grid", gap: 7 }}>
          {ETAPAS_OPERACIONAIS.map((etapa, i) => {
            const selecionada = destino === etapa.id;
            return <button type="button" key={etapa.id} role="radio" aria-checked={selecionada}
              onClick={() => { setDestino(etapa.id); setFluxo(null); setConcordou(false); }}
              style={{ display: "flex", gap: 11, alignItems: "center", textAlign: "left", borderRadius: 12, padding: 12, border: `1px solid ${selecionada ? "#832B40" : "#EBE0E2"}`, background: selecionada ? "#FAF0F2" : "white", color: "#6B4350" }}>
              <span style={{ display: "grid", placeItems: "center", width: 26, height: 26, borderRadius: 99, flexShrink: 0, background: selecionada ? "#832B40" : "#F2E8EA", color: selecionada ? "white" : "#977A82", fontSize: 11, fontWeight: 700 }}>{i+1}</span>
              <span><b style={{ display: "block", fontSize: 12 }}>{etapa.label}</b><small style={{ display: "block", fontSize: 10, marginTop: 3, opacity: .78 }}>{etapa.descricao}</small></span>
            </button>;
          })}
          {cliente.etapaOperacional && <button type="button" role="radio" aria-checked={restaurar}
            onClick={() => { setDestino(null); setFluxo(null); }}
            style={{ border: "1px solid #E5CCCE", borderRadius: 12, padding: 12, color: "#842B40", fontSize: 12, background: restaurar ? "#FAF0F2" : "white", textAlign: "left" }}>
            Restaurar processo automático ({rotuloEtapaOperacional(calculada)})
          </button>}
        </div>
      </>}
      {!carregando && !erro && passo === 1 && <>
        <div>
          <b style={{ fontSize: 13, color: "#7B2638" }}>{restaurar ? "Retomar os processos automáticos" : rotuloEtapaOperacional(destino)}</b>
          <p style={{ fontSize: 11, color: "#806B70", marginTop: 5 }}>As opções seguem os fluxos existentes. Somente ações cujos requisitos estejam realmente atendidos podem ser habilitadas.</p>
        </div>
        {!restaurar && <div role="radiogroup" aria-label="Fluxo que será liberado no app" style={{ display: "grid", gap: 8 }}>
          {opcoes.filter(o => o.etapa === destino).map(o => {
            const selecionado = fluxo === o.id;
            return <button type="button" role="radio" aria-checked={selecionado} key={o.id}
              disabled={Boolean(o.bloqueio)} onClick={() => { setFluxo(o.id); setConcordou(false); }}
              style={{ textAlign: "left", borderRadius: 13, border: `1px solid ${selecionado ? "#82273C" : "#E8DEE0"}`, background: selecionado ? "#FAF0F2" : "#FFF", padding: 12, color: o.bloqueio ? "#A99CA0" : "#58474D", opacity: o.bloqueio ? .75 : 1, cursor: o.bloqueio ? "not-allowed" : "pointer" }}>
              <span style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <b style={{ fontSize: 12 }}>{o.titulo}</b>
                <small style={{ fontSize: 10, fontWeight: 800, color: o.bloqueio ? "#A47F24" : "#587F5F" }}>{o.bloqueio ? "PENDENTE" : selecionado ? "SELECIONADO" : "DISPONÍVEL"}</small>
              </span>
              <span style={{ display: "block", marginTop: 5, fontSize: 11, lineHeight: 1.5 }}>{o.resumo}</span>
              {o.bloqueio && <span style={{ display: "block", marginTop: 8, color: "#986C22", fontSize: 10, lineHeight: 1.5 }}>{o.bloqueio}</span>}
            </button>;
          })}
        </div>}
        <label style={{ display: "grid", gap: 6, fontSize: 12, fontWeight: 800, color: "#5D4B50" }}>
          Justificativa interna obrigatória
          <textarea value={motivo} onChange={e=>setMotivo(e.target.value)} rows={3} maxLength={500}
            placeholder="Ex.: cadastro importado já possui levantamento aprovado; liberar escolha do custeio."
            style={{ padding: 12, background: "#FFF", border: "1px solid #E4D5D8", borderRadius: 11, color: "#45393D", resize: "vertical", fontSize: 12 }} />
          <small style={{ color: "#8D7880", fontSize: 10, fontWeight: 400 }}>{motivo.trim().length}/500 caracteres · mínimo de 15 · visível apenas no histórico administrativo</small>
        </label>
        {atualIgual && <p style={{ color: "#946E22", fontSize: 11 }}>Esse fluxo já está selecionado. Escolha outro, se necessário.</p>}
      </>}
      {!carregando && !erro && passo === 2 && <>
        <div style={{ background: "#FFF", border: "1px solid #E6D5D8", borderRadius: 14, padding: 15 }}>
          <span style={{ fontSize: 10, fontWeight: 800, color: "#A47E86", letterSpacing: ".08em" }}>CONTEÚDO PREVISTO NO APP</span>
          <h3 style={{ color: "#7D2434", fontFamily: "Georgia, serif", fontSize: 21, margin: "9px 0 7px" }}>{restaurar ? "Acompanhamento do processo" : previa?.titulo}</h3>
          <p style={{ fontSize: 12, color: "#65595B", lineHeight: 1.6 }}>{restaurar ? "O aplicativo seguirá a etapa calculada pelas ações registradas." : previa?.texto}</p>
          {!restaurar && previa && <div style={{ borderRadius: 11, background: "#F5F8F5", marginTop: 13, padding: 12, color: "#416A4B", fontSize: 11, lineHeight: 1.5 }}>
            <b>Componente original disponível</b>
            <p style={{ marginTop: 5 }}>{previa.elemento}</p>
          </div>}
          {!restaurar && <div style={{ borderTop: "1px solid #EEE2E3", marginTop: 13, paddingTop: 12, color: "#4E7859", fontSize: 11 }}>
            <b>Continuidade do processo</b><p style={{ marginTop: 5, lineHeight: 1.5 }}>{opcao?.proximo}</p>
          </div>}
        </div>
        {impacto && impacto.avisos.length > 0 && <div style={{ border: "1px solid #EAD8AC", borderRadius: 12, background: "#FFF9EB", padding: 12, color: "#7D652E", fontSize: 11, lineHeight: 1.55 }}>
          <b>Verificações importantes</b>
          {impacto.avisos.map((aviso,i)=><p key={i} style={{ marginTop: 6 }}>{aviso}</p>)}
        </div>}
        <p style={{ fontSize: 11, color: "#726169" }}>Esta ação altera o ponto de entrada do app e a fila de acompanhamento, sem modificar lançamentos financeiros, reservas, assinaturas ou confirmações. As próximas etapas seguem as validações do processo original.</p>
        <label style={{ display: "flex", alignItems: "flex-start", gap: 9, fontSize: 11, lineHeight: 1.5, color: "#5B4D52" }}>
          <input type="checkbox" checked={concordou} onChange={e=>setConcordou(e.target.checked)} style={{ marginTop: 4, accentColor: "#842B40" }}/>
          Confirmo este fluxo e os requisitos existentes para a cliente.
        </label>
      </>}
    </div>
  </V46Modal>;
}
