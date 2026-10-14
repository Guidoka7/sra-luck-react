import { useState } from "react";
import { QUANTIDADE_PARCELAS_OPCOES } from "@/types/database";
import styles from "./ClienteDrawer.module.css";

export function QuantidadeParcelasField({ id, value, onChange }: {
  id: string;
  value: number;
  onChange: (quantidade: number) => void;
}) {
  const [personalizado, setPersonalizado] = useState(false);
  const custom = personalizado || !QUANTIDADE_PARCELAS_OPCOES.includes(value);
  const valido = Number.isInteger(value) && value >= 1 && value <= 240;
  return <>
    <select id={id} className={styles.input} value={custom ? "personalizado" : String(value)}
      onChange={event => {
        const usarPersonalizado = event.target.value === "personalizado";
        setPersonalizado(usarPersonalizado);
        if (!usarPersonalizado) onChange(Number(event.target.value));
      }}>
      {QUANTIDADE_PARCELAS_OPCOES.map(q => <option key={q} value={q}>{q}x</option>)}
      <option value="personalizado">Personalizado (exceção)</option>
    </select>
    {custom && <input id={`${id}-custom`} className={styles.input} type="number" inputMode="numeric"
      min={1} max={240} step={1} value={value || ""} aria-label="Quantidade personalizada de parcelas"
      aria-invalid={!valido} aria-describedby={`${id}-ajuda`}
      onChange={event => onChange(Number(event.target.value))} />}
    {custom && <small id={`${id}-ajuda`} className={styles.muted} role={valido ? undefined : "alert"}>
      {valido ? "Escolha de 1 a 240 parcelas. Confira a taxa administrativa da exceção." : "Informe um número inteiro de 1 a 240 parcelas."}
    </small>}
  </>;
}
