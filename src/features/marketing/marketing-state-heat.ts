/** Mapa coroplético de intensidade relativa ao pico nacional da seleção.
 * Calcula por UF a partir do mesmo agregado municipal do relatório de vendas.
 * Não confundir volume de contratos com clientes únicos, leads ou gasto em anúncios.
 * Um recorte sem dados oficiais permanece cinza, nunca gera vendas de exemplo.
 */
import { vendasNoCanal, type SalesChannel, type SalesMapPoint } from "./marketing-sales-map-data";

export const ESTADO_SEM_MOVIMENTO = "#E3E7ED";
const PALETTE: ReadonlyArray<readonly [number, readonly [number,number,number]]> = [
 [0,[255,246,234]],   // laranja muito claro: primeiro movimento
 [.18,[255,219,170]], // baixo volume
 [.42,[254,166,99]],  // laranja
 [.70,[235,99,54]],   // vermelho-alaranjado
 [1,[183,37,43]],     // pico nacional: vermelho intenso
];
const limit=(v:number)=>Math.max(0,Math.min(1,v));
const hex=(n:number)=>Math.round(n).toString(16).padStart(2,"0").toUpperCase();

/** Uso de intervalos contínuos impede "degraus" artificiais entre UFs próximas. */
export function corDoEstado(quantidade:number,maximo:number):string {
 if(!Number.isFinite(quantidade)||!Number.isFinite(maximo)||quantidade<=0||maximo<=0)return ESTADO_SEM_MOVIMENTO;
 const relative=limit(quantidade/maximo);
 const upper=PALETTE.findIndex(([t])=>t>=relative);
 if(upper<=0)return "#FFF6EA";
 const [endAt,end]=PALETTE[upper], [startAt,start]=PALETTE[upper-1];
 const blend=limit((relative-startAt)/(endAt-startAt));
 return "#"+[0,1,2].map(i=>hex(start[i]+(end[i]-start[i])*blend)).join("");
}
export type ResumoCalorEstados={porUf:Record<string,number>;pico:number;estadoPico:string|null;total:number};
/** Sempre compara UFs no mesmo denominador: pico nacional no ANO e CANAL selecionados.
 * A seleção de uma UF não recalibra a escala — evita interpretações erradas.
 */
export function mapaCalorPorEstado(pontos:ReadonlyArray<SalesMapPoint>,canal:SalesChannel):ResumoCalorEstados {
 const porUf:Record<string,number>={};
 for(const p of pontos){
  const volume=vendasNoCanal(p,canal);
  if(volume>0 && Number.isFinite(volume))porUf[p.uf]=(porUf[p.uf]??0)+volume;
 }
 let pico=0,estadoPico:string|null=null,total=0;
 for(const uf of Object.keys(porUf).sort()){
  const volume=porUf[uf];total+=volume;
  if(volume>pico){pico=volume;estadoPico=uf;}
 }
 return {porUf,pico,estadoPico,total};
}
