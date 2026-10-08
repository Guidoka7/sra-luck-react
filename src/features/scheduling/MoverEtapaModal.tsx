import { useState } from "react";
import { centralApi, MOTIVOS_MOVER_ETAPA, type MotivoMoverEtapa } from "./api";
import { ETAPA_POR_ID } from "./jornada";
import { movimentoEtapa, type AcaoMovimento } from "./moverEtapa";
import type { CartaoCliente, EstagioCentral } from "./types";
import { V46Modal } from "./V46Modal";

/** Confirma a mudança de etapa (ou explica a ação real necessária quando ela não pode ser forçada). */
export function MoverEtapaModal({ c, real, destino, concluido, onClose, executar, onAcao }: {
  c: CartaoCliente; real: EstagioCentral; destino: EstagioCentral; concluido: boolean;
  onClose: () => void;
  executar: (chave: string, fn: () => Promise<unknown>, sucesso: string) => Promise<boolean>;
  onAcao: (a: AcaoMovimento) => void;
}) {
  const [motivo, setMotivo] = useState<MotivoMoverEtapa | "">("");
  const [enviando, setEnviando] = useState(false);
  const mov = movimentoEtapa(c, real, destino, concluido);
  const info = ETAPA_POR_ID.get(destino)!;
  const titulo = mov?.tipo === "avancar" ? `Avançar para ${info.titulo}` : mov?.tipo === "voltar" ? `Voltar para ${info.titulo}` : info.titulo;

  async function confirmar() {
    if (!motivo || enviando || !mov || mov.tipo === "bloqueado") return;
    setEnviando(true);
    try {
      const ok = await executar("moverEtapa", () => centralApi.moverEtapa(c.id, destino, motivo), `${c.nome} agora está em ${info.titulo}.`);
      if (ok) onClose();
    } finally { setEnviando(false); }
  }

  if (!mov || mov.tipo === "bloqueado") {
    return <V46Modal titulo={titulo} subtitulo={`Etapa ${info.numero}`} onClose={onClose} footer={<>
      <button type="button" className="secondary-btn" onClick={onClose}>Fechar</button>
      {mov?.tipo === "bloqueado" && mov.acao && <button type="button" className="primary-btn" onClick={() => onAcao(mov.acao!.id)}>{mov.acao.rotulo}</button>}
    </>}>
      <p>{mov?.tipo === "bloqueado" ? mov.motivo : "A cliente já está nesta etapa."}</p>
    </V46Modal>;
  }

  return <V46Modal titulo={titulo} subtitulo={`${c.nome} · Etapa ${info.numero}`} onClose={onClose} bloqueado={enviando} footer={<>
    <button type="button" className="secondary-btn" onClick={onClose} disabled={enviando}>Cancelar</button>
    <button type="button" className={mov.tipo === "voltar" ? "danger-btn" : "primary-btn"} onClick={confirmar} disabled={!motivo || enviando} aria-busy={enviando}>
      {enviando ? "Salvando…" : mov.tipo === "voltar" ? "Voltar etapa" : "Avançar etapa"}
    </button>
  </>}>
    <p>O que acontece:</p>
    <ul className="pr-mover-efeitos">{mov.efeitos.map((e) => <li key={e}>{e}</li>)}</ul>
    <span className="field" style={{ display: "block" }}>
      <label htmlFor="mover-etapa-motivo">Motivo</label>
      <select id="mover-etapa-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value as MotivoMoverEtapa)}>
        <option value="">Selecione…</option>
        {MOTIVOS_MOVER_ETAPA.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
      </select>
      <small>Fica registrado no histórico da cliente.</small>
    </span>
  </V46Modal>;
}
