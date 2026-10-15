import { BANCOS_PERFIL, unirOpcoesVenda, type OpcoesVenda } from "../src/lib/opcoesVenda";
type Row = Record<string, any>;
export function montarOpcoesVenda(crm: Row | null, extras: Row[], clientes: Row[]): OpcoesVenda {
 const vendedoras: string[] = [], origens: string[] = [];
 for (const funil of crm?.funis ?? []) for (const filtro of funil.filtros ?? []) {
  const nomes = (filtro.valores ?? []).map((v: Row) => v.rotulo).filter((n: unknown) => typeof n === "string");
  if (["deal_field:owner_id", "deal:nome-da-vendedora", "deal:vendedora-que-realizou-a-reuniao"].includes(filtro.fonte)) vendedoras.push(...nomes);
  if (["deal_field:source_id", "deal_field:campaign_id", "deal:como-ficou-sabendo-da-sra-luck"].includes(filtro.fonte)) origens.push(...nomes);
 }
 return {
  bancos: unirOpcoesVenda(BANCOS_PERFIL, extras.filter(r => r.dados?.tipo === "banco").map(r => r.dados.nome), clientes.map(r => r.banco)),
  vendedoras: unirOpcoesVenda(vendedoras, extras.filter(r => r.dados?.tipo === "vendedora").map(r => r.dados.nome), clientes.map(r => r.consultora)),
  origens: unirOpcoesVenda(origens, clientes.map(r => r.origem_venda)),
 };
}
