import {describe,expect,it} from "vitest";
import {DEMO_CLIENTS} from "./marketing-demo-data";
import {demoAgendaRows} from "./DemoAgendaPanel";

describe("agenda de homologação isolada dos 500 clientes",()=>{
 it("reproduz cenários sem utilizar a agenda real",()=>{
  const rows=demoAgendaRows();
  expect(DEMO_CLIENTS).toHaveLength(500);
  expect(rows.filter(x=>x.tipo==="termos")).toHaveLength(400);
  expect(rows.filter(x=>x.tipo==="liberacao")).toHaveLength(166);
  expect(rows.filter(x=>x.tipo==="cirurgia")).toHaveLength(133);
  expect(new Set(rows.map(x=>x.clienteId)).size).toBeGreaterThan(390);
  expect(rows.every(x=>x.clienteId.startsWith("DEMO-")&&/^\d{4}-\d{2}-\d{2}$/.test(x.data))).toBe(true);
 });
 it("não mistura operações reais na agenda fictícia",()=>{
  const rows=demoAgendaRows();
  expect(rows.some(x=>x.status==="Cancelado")).toBe(true);
  expect(rows.some(x=>x.status==="Confirmado")).toBe(true);
  expect(rows.some(x=>x.status==="Realizado")).toBe(true);
  expect(rows.every(x=>x.id.match(/^[tlc]\d+$/))).toBe(true);
 });
});
