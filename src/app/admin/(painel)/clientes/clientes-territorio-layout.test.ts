import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const page=fs.readFileSync(path.join(process.cwd(),"src/app/admin/(painel)/clientes/page.tsx"),"utf8");
const css=fs.readFileSync(path.join(process.cwd(),"src/components/admin/lista/AdminLista.module.css"),"utf8");
const profile=fs.readFileSync(path.join(process.cwd(),"src/components/admin/cliente-drawer/PerfilPanel.tsx"),"utf8");

describe("Lista Clientes: localização e modalidade sem desorganizar a tabela",()=>{
 it("mantém as colunas originais e não cria colunas comprimidas para localização",()=>{
  expect(page).toContain("<th>Campanha</th><th>Banco</th><th>Status</th>");
  expect(page).toContain("<th>Origem</th><th>Valor</th><th>Status</th>");
  expect(page).not.toContain("<th>Cidade / UF</th>");
  expect(page).not.toContain("<OrigemCelulas");
  expect(css).toContain(".territorialTable tbody tr{height:66px}");
 });
 it("mostra localização e modalidade em leitura abaixo do nome tanto na lista quanto no CRM",()=>{
  expect(page).toContain("function OrigemResumo");
  expect((page.match(/<OrigemResumo registro=/g)||[])).toHaveLength(4);
  expect(page).toContain("modalidadeVendaCrm(registro.tipo_agendamento_crm)");
  expect(page).toContain("cidade||\"—\"");
 });
 it("toda edição acontece no perfil e não por botão ou modal da tabela",()=>{
  expect(page).not.toMatch(/EditarOrigemVendaModal|setGeoAlvo|Editar cidade e modalidade/);
  expect(page).toContain('onClick={() => abrir(c, "profile")}');
  expect(page).toContain('onClick={() => abrirVenda(v)}');
  expect(profile).toContain('head("sale", "Informações da venda", "tag")');
  expect(profile).toContain("<OrigemVendaFields value={cad.origemVendaDados}");
 });
});
