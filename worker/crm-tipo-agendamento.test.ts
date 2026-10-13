import { describe,expect,it } from "vitest";
import { TIPO_AGENDAMENTO_RD_SLUG,tipoAgendamentoCrmDoDeal } from "./crm-tipo-agendamento";
import fs from "node:fs";
import path from "node:path";

describe("Tipo de agendamento do RD Station como fonte oficial online/presencial",()=>{
 it("lê exatamente o campo personalizado confirmado no CRM em formato objeto",()=>{
  expect(TIPO_AGENDAMENTO_RD_SLUG).toBe("tipo-de-agendamento-presencial-ou-online");
  expect(tipoAgendamentoCrmDoDeal({custom_fields:{[TIPO_AGENDAMENTO_RD_SLUG]:"Presencial"}})).toBe("presencial");
  expect(tipoAgendamentoCrmDoDeal({custom_fields:{[TIPO_AGENDAMENTO_RD_SLUG]:"Online"}})).toBe("online");
 });
 it("aceita formato legado de lista sem confundir com outros campos",()=>{
  expect(tipoAgendamentoCrmDoDeal({custom_fields:[{custom_field:{slug:TIPO_AGENDAMENTO_RD_SLUG},value:"Online"}]})).toBe("online");
  expect(tipoAgendamentoCrmDoDeal({custom_fields:{"tipo-de-venda":"Online"}})).toBeNull();
  expect(tipoAgendamentoCrmDoDeal({custom_fields:{"agendamento":"Online"}})).toBeNull();
 });
 it("mantém não informado quando valor está ausente, inválido ou ambíguo",()=>{
  expect(tipoAgendamentoCrmDoDeal({custom_fields:{[TIPO_AGENDAMENTO_RD_SLUG]:null}})).toBeNull();
  expect(tipoAgendamentoCrmDoDeal({custom_fields:{[TIPO_AGENDAMENTO_RD_SLUG]:"Não agendado"}})).toBeNull();
  expect(tipoAgendamentoCrmDoDeal({custom_fields:{[TIPO_AGENDAMENTO_RD_SLUG]:["Online","Presencial"]}})).toBeNull();
  expect(tipoAgendamentoCrmDoDeal(null)).toBeNull();
 });
 it("importação, lista e Marketing usam campo correto, mantendo ajuste manual independente",()=>{
  const read=(p:string)=>fs.readFileSync(path.join(process.cwd(),p),"utf8");
  const importer=read("worker/crm-importacao.ts"),sales=read("worker/admin-novas-vendas.ts");
  const admin=read("worker/admin-api.ts"),map=read("worker/marketing-territorio.ts");
  const list=read("src/app/admin/(painel)/clientes/page.tsx");
  const profile=read("src/components/admin/useClienteCadastro.ts");
  expect(importer).toContain("tipo_agendamento_crm: tipoAgendamentoCrmDoDeal(s.raw)");
  expect(importer).toContain("...canalOriginal, ...patch");
  expect(sales).toContain("modalidadeCrm(venda.tipo_agendamento_crm)");
  expect(admin).toContain("modalidadeCrm(v.tipo_agendamento_crm)");
  expect(map).toContain("modalidadeCrm(v.tipo_agendamento_crm)");
  expect(list).toContain("modalidadeVendaCrm(registro.tipo_agendamento_crm)");
  expect(profile).toContain("preCadastro?.tipo_agendamento_crm");
  expect(importer).toContain("snapshotUpdatePreservandoLocal");
 });
});
