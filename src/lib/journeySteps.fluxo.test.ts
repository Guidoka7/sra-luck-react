import { describe, expect, it } from "vitest";
import { destacarFluxoNaJornada, type JourneyStep } from "./journeySteps";

const id = ["contratar","pagamento","levantamento","custeio","assinatura","liberacao-cirurgica","data-cirurgia","cirurgia"];
const passos = id.map((x)=>({
  id:x, title:x, icon:()=>null, status:"done" as const,
  description: x==="data-cirurgia"?"Sua cirurgia está programada para amanhã.":"Confirmação real",
})) satisfies JourneyStep[];

describe("Jornada no app após direcionamento do Admin",()=>{
  it("volta visualmente de cirurgia para parcelas sem apagar dados de base",()=>{
    const novo = destacarFluxoNaJornada(passos,"percentual");
    expect(novo[1].status).toBe("current");
    expect(novo.slice(2).every(p=>p.status==="upcoming")).toBe(true);
    expect(novo[6].description).not.toContain("programada para amanhã");
    expect(passos[6].status).toBe("done"); // a fonte original permanece intacta
  });
  it("marca como atual a etapa de escolha dos termos mesmo se restarem fatos antigos",()=>{
    const novo=destacarFluxoNaJornada(passos,"data");
    expect(novo[4].status).toBe("current");
    expect(novo[5].status).toBe("upcoming");
  });
  it("sem intervenção respeita integralmente a linha do tempo original",()=>{
    expect(destacarFluxoNaJornada(passos,null)).toBe(passos);
  });
});
