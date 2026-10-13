import { describe,expect,it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const file=(p:string)=>path.join(process.cwd(),p);
const read=(p:string)=>fs.readFileSync(file(p),"utf8");
describe("exclusão permanente do modo de demonstração da branch do Junto",()=>{
 it("não distribui bases fictícias ou componentes demonstrativos",()=>{
  for(const p of [
   "src/features/marketing/marketing-demo-clients.json",
   "src/features/marketing/marketing-demo-data.ts",
   "src/features/marketing/DemoClientsCatalog.tsx",
   "src/features/marketing/DemoOperationsView.tsx",
   "src/features/marketing/DemoAgendaPanel.tsx",
   "src/features/demo/demo-dataset.ts"
  ])expect(fs.existsSync(file(p)),p).toBe(false);
 });
 it("rotas operacionais não oferecem acesso ao modo demo",()=>{
  for(const p of [
   "src/main.tsx",
   "src/app/admin/(painel)/clientes/page.tsx",
   "src/app/admin/(painel)/financeiro/page.tsx",
   "src/app/admin/(painel)/agenda/page.tsx",
   "src/features/marketing/MarketingMappingSales.tsx",
   "src/features/marketing/MarketingClientsReport.tsx"
  ]) {
   const s=read(p);
   expect(s,p).not.toMatch(/demoRequested|demoAllowed|DEMO_CLIENTS|DemoOperationsView|DemoClientsCatalog|demo=1|marketing-demo-data/);
  }
 });
 it("preserva mapa municipal e consulta autenticada de dados reais",()=>{
  const s=read("src/features/marketing/MarketingMappingSales.tsx");
  expect(s).toContain("/api/admin/marketing/vendas-mapa?ano=");
  expect(s).toContain("cidadesComMovimento(filteredPoints,channel)");
  expect(s).toContain("MarketingClientsReport");
 });
});
