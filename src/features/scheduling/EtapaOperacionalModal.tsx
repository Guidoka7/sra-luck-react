import { useState } from "react";
import { toast } from "sonner";
import { ETAPAS_OPERACIONAIS, impactoMudancaEtapa, rotuloEtapaOperacional, type EtapaOperacional } from "@/lib/etapaOperacional";
import type { CartaoCliente, EstagioDrawer } from "./types";
import { centralApi } from "./api";
import { V46Modal } from "./V46Modal";

export function EtapaOperacionalModal({ cliente, etapaAtual, onClose, onDone }: {
  cliente: CartaoCliente;
  etapaAtual: EstagioDrawer;
  onClose: () => void;
  onDone: () => Promise<void> | void;
}) {
  const [destino, setDestino] = useState<EtapaOperacional | null>(cliente.etapaOperacional?.etapa ?? null);
  const [motivo, setMotivo] = useState("");
  const [revisando, setRevisando] = useState(false);
  const [confirmouImpacto, setConfirmouImpacto] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const calculada = cliente.etapaCalculada ?? etapaAtual;
  const modoRestaurar = destino === null;
  const novo = destino ?? calculada;
  const impacto = impactoMudancaEtapa(etapaAtual, novo as EtapaOperacional, {
    dataTermos: cliente.dataTermos, dataCirurgia: cliente.dataCirurgia,
    quitacaoStatus: cliente.quitacaoStatus, processoConcluidoEm: cliente.processoConcluidoEm,
  });
  const mesmaEtapa = modoRestaurar ? !cliente.etapaOperacional : cliente.etapaOperacional?.etapa === destino;
  const motivoValido = motivo.trim().length >= 15 && motivo.trim().length <= 500;
  const valida = !mesmaEtapa && motivoValido && etapaAtual !== "concluido";

  async function salvar() {
    if (!valida || !confirmouImpacto || salvando) return;
    setSalvando(true);
    try {
      await centralApi.direcionarEtapa(cliente.id, destino, motivo.trim(), cliente.etapaOperacional?.registroId ?? null);
      toast.success(modoRestaurar ? "Etapa automática restaurada." : "Jornada direcionada e registrada no histórico.");
      await onDone();
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível atualizar a etapa.");
      setRevisando(false);
      setConfirmouImpacto(false);
    } finally {
      setSalvando(false);
    }
  }

  return <V46Modal
    titulo={revisando ? "Confirmar movimentação" : "Mover etapa da jornada"}
    subtitulo={cliente.nome}
    onClose={onClose}
    bloqueado={salvando}
    className="sl-mover-etapa-modal"
    footer={<>
      <button className="secondary-btn" type="button" disabled={salvando} onClick={revisando ? () => { setRevisando(false); setConfirmouImpacto(false); } : onClose}>
        {revisando ? "Voltar" : "Cancelar"}
      </button>
      <button className="primary-btn" type="button" disabled={salvando || (revisando ? !confirmouImpacto : !valida)}
        onClick={() => revisando ? void salvar() : setRevisando(true)}>
        {salvando ? "Salvando…" : revisando ? "Confirmar alteração" : "Revisar alteração"}
      </button>
    </>}
  >
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ background: "#F9F1F2", border: "1px solid #E8D1D4", padding: "12px 14px", borderRadius: 14 }}>
        <span style={{ color: "#91727B", fontSize: 10, fontWeight: 800, letterSpacing: ".06em" }}>ETAPA OPERACIONAL ATUAL</span>
        <div style={{ color: "#772939", fontWeight: 800, marginTop: 4, fontSize: 15 }}>{rotuloEtapaOperacional(etapaAtual)}</div>
        {cliente.etapaOperacional && <div style={{ fontSize: 11, color: "#785C61", marginTop: 5 }}>Direcionada pela equipe · Motivo anterior: {cliente.etapaOperacional.motivo}</div>}
      </div>
      {!revisando ? <>
        <div>
          <div style={{ fontSize: 12, fontWeight: 800, marginBottom: 8 }}>Escolha a etapa de destino</div>
          <div role="radiogroup" aria-label="Nova etapa do processo" style={{ display: "grid", gap: 6 }}>
            {ETAPAS_OPERACIONAIS.map((item, i) => {
              const checked = destino === item.id;
              return <button type="button" role="radio" aria-checked={checked} key={item.id} onClick={() => setDestino(item.id)}
                style={{ display: "flex", alignItems: "center", gap: 11, width: "100%", textAlign: "left", padding: "10px 12px", background: checked ? "#F8ECEE" : "#FFF", color: checked ? "#792837" : "#63535A", border: `1px solid ${checked ? "#9A4F5A" : "#E9DDE0"}`, borderRadius: 11 }}>
                <span style={{ width: 25, height: 25, display: "grid", placeItems: "center", borderRadius: 99, background: checked ? "#792837" : "#F1E7E9", color: checked ? "#FFF" : "#957A80", fontWeight: 800, fontSize: 11, flexShrink: 0 }}>{i + 1}</span>
                <span style={{ flex: 1, minWidth: 0 }}><strong style={{ display: "block", fontSize: 12 }}>{item.label}</strong><small style={{ fontSize: 10, opacity: .75 }}>{item.descricao}</small></span>
                {checked && <span aria-hidden="true">✓</span>}
              </button>;
            })}
            {cliente.etapaOperacional && <button type="button" role="radio" aria-checked={modoRestaurar} onClick={() => setDestino(null)}
              style={{ padding: "11px 12px", textAlign: "left", borderRadius: 11, border: `1px solid ${modoRestaurar ? "#9A4F5A" : "#E9DDE0"}`, color: "#7A2632", background: modoRestaurar ? "#F8ECEE" : "#FFF", fontSize: 12, fontWeight: 700 }}>
              ↻ Restaurar etapa automática ({rotuloEtapaOperacional(calculada)})
            </button>}
          </div>
        </div>
        <label style={{ display: "grid", gap: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 800 }}>Justificativa obrigatória</span>
          <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} rows={3}
            placeholder="Ex.: contrato reajustado; retornar para regularização das parcelas sem cancelar a cirurgia automaticamente"
            style={{ resize: "vertical", border: "1px solid #E3D4D6", borderRadius: 11, background: "#FFF", padding: 12, color: "#3C3033", fontSize: 12, width: "100%" }} />
          <small style={{ color: "#957E83", fontSize: 10 }}>{motivo.trim().length}/500 · mínimo de 15 caracteres · auditado com usuário e data</small>
        </label>
      </> : <>
        <div style={{ fontSize: 12, lineHeight: 1.6 }}>
          <div style={{ color: "#937D80", marginBottom: 6 }}>A alteração será:</div>
          <strong style={{ color: "#7A2632" }}>{rotuloEtapaOperacional(etapaAtual)} → {rotuloEtapaOperacional(novo)}</strong>
          <p style={{ marginTop: 9, color: "#584D50" }}>Motivo: {motivo.trim()}</p>
        </div>
        <div role="alert" style={{ border: "1px solid #EAD6A5", background: "#FFF9ED", padding: 13, borderRadius: 13, color: "#795D23", fontSize: 11, lineHeight: 1.6 }}>
          <strong>O que essa movimentação faz</strong>
          <p style={{ margin: "5px 0 0" }}>Atualiza a etapa de acompanhamento no Admin e no app. Não altera pagamentos, baixa parcelas, assinaturas, reservas nem contratos.</p>
          {impacto.avisos.map((aviso, index) => <p key={index} style={{ margin: "5px 0 0" }}>• {aviso}</p>)}
        </div>
        <label style={{ display: "flex", gap: 9, alignItems: "flex-start", fontSize: 11, lineHeight: 1.5, cursor: "pointer" }}>
          <input type="checkbox" checked={confirmouImpacto} onChange={(e) => setConfirmouImpacto(e.target.checked)} style={{ marginTop: 3, accentColor: "#7A2632" }} />
          <span>Revisei os efeitos e confirmo que a mudança de etapa não substitui as validações financeiras e cirúrgicas.</span>
        </label>
      </>}
    </div>
  </V46Modal>;
}
