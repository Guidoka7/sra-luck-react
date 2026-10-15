/**
 * Localização declarada no Perfil e modalidade efetivamente informada pela venda RD.
 * Não inferir cidade/UF por DDD, IP, CPF, conta bancária ou unidade de atendimento.
 */
export const UFS_BR = new Set([
  "AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS",
  "MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO",
]);

function valor(v: unknown) {
  return typeof v === "string" ? v.normalize("NFC").trim().replace(/\s+/g, " ") : "";
}

export function modalidadeComprovada(v: unknown): "online" | "presencial" | null {
  const t = valor(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (["online", "on-line", "on line", "virtual", "remoto"].includes(t)) return "online";
  if (t === "presencial") return "presencial";
  return null;
}

type GeografiaEntrada = { ufOrigem?: unknown; cidadeOrigem?: unknown; municipioIbge?: unknown; modalidadeVenda?: unknown; regiaoOrigem?: unknown };
type Resultado = { ok: true; patch: Record<string,string|null> } | { ok: false; erro: string };

/** Os quatro campos só podem ser alterados no Perfil; ausência mantém o valor salvo. */
export function validarGeografiaDoPerfil(entrada: GeografiaEntrada): Resultado {
  const patch: Record<string,string|null> = {};
  if (entrada.ufOrigem !== undefined) {
    const uf = valor(entrada.ufOrigem).toUpperCase();
    if (uf && !UFS_BR.has(uf)) return { ok:false, erro:"Selecione uma UF brasileira válida." };
    patch.uf_origem = uf || null;
  }
  if (entrada.cidadeOrigem !== undefined) {
    const cidade = valor(entrada.cidadeOrigem);
    if (cidade.length > 120 || /[<>\u0000-\u001F]/.test(cidade)) return { ok:false, erro:"Informe uma cidade válida (até 120 caracteres)." };
    patch.cidade_origem = cidade || null;
  }
  if (entrada.regiaoOrigem !== undefined) {
    const regiao = valor(entrada.regiaoOrigem);
    if (regiao.length > 120 || /[<>\u0000-\u001F]/.test(regiao))
      return {ok:false,erro:"Informe uma região/localidade válida (até 120 caracteres)."};
    patch.regiao_origem = regiao || null;
  }
  if (entrada.municipioIbge !== undefined) {
    const ibge = valor(entrada.municipioIbge);
    if (ibge && !/^\d{7}$/.test(ibge)) return { ok:false, erro:"Código IBGE precisa ter sete dígitos." };
    patch.municipio_ibge = ibge || null;
  }
  if (entrada.modalidadeVenda !== undefined) {
    const raw = valor(entrada.modalidadeVenda);
    const modalidade = modalidadeComprovada(raw);
    if (raw && !modalidade) return { ok:false, erro:"Modalidade deve ser Online ou Presencial." };
    patch.modalidade_venda = modalidade;
  }
  // O código municipal é vinculado à cidade e UF, não pode ser mantido se a cidade for apagada.
  if ("cidade_origem" in patch && patch.cidade_origem === null && !("municipio_ibge" in patch)) patch.municipio_ibge = null;
  if ("cidade_origem" in patch && patch.cidade_origem === null && !("regiao_origem" in patch)) patch.regiao_origem = null;
  return {ok:true,patch};
}
