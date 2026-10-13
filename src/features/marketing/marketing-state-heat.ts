/** Mapa coroplético de intensidade relativa ao pico nacional da seleção.
 * Calcula por UF a partir do mesmo agregado municipal do relatório de vendas.
 * Não confundir volume de contratos com clientes únicos, leads ou gasto em anúncios.
 * Um recorte sem dados oficiais permanece cinza, nunca gera vendas de exemplo.
 */
import { vendasNoCanal, type SalesChannel, type SalesMapPoint } from "./marketing-sales-map-data";

export const ESTADO_SEM_MOVIMENTO = "#E3E7ED";
const PALETTE: ReadonlyArray<readonly [number, readonly [number,number,number]]> = [
 [0,[255,247,238]],   // champagne claro: primeiro movimento
 [.18,[243,220,197]], // dourado suave: baixo volume
 [.42,[220,165,159]], // rosé: movimento intermediário
 [.70,[178,109,134]], // rosa profundo: movimento alto
 [1,[103,59,80]],   // vinho Sra. Luck: pico nacional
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
export type MovimentoPorUf={uf:string;online:number;presencial:number};
/** Apenas agregados com UF verificada e SEM município identificado.
 * Registros sem UF não viram ondas ou pontos arbitrários no mapa.
 */
export const movimentoSemCidade=(items:ReadonlyArray<MovimentoPorUf>,canal:SalesChannel)=>
 items.reduce<Record<string,number>>((totals,item)=>{
  const count=canal==="ambos"?item.online+item.presencial:canal==="online"?item.online:item.presencial;
  if(count>0&&Number.isSafeInteger(count))totals[item.uf]=(totals[item.uf]??0)+count;
  return totals;
 },{});
export type CidadeComMovimento={municipioId:string;municipio:string;uf:string;latitude:number;longitude:number;volume:number};
/** Marcadores no centroide MUNICIPAL validado, nunca no centro do estado.
 * Ordenação permite animar somente os mais relevantes sem perder cidades menores.
 */
export function cidadesComMovimento(pontos:ReadonlyArray<SalesMapPoint>,canal:SalesChannel):CidadeComMovimento[]{
 return pontos.map(p=>({municipioId:p.municipioId,municipio:p.municipio,uf:p.uf,
  latitude:p.latitude,longitude:p.longitude,volume:vendasNoCanal(p,canal)}))
 .filter(p=>p.volume>0&&Number.isSafeInteger(p.volume)&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude))
 .sort((a,b)=>b.volume-a.volume||a.municipioId.localeCompare(b.municipioId));
}
export type ResumoCalorEstados={porUf:Record<string,number>;pico:number;estadoPico:string|null;total:number};
/** Sempre compara UFs no mesmo denominador: pico nacional no ANO e CANAL selecionados.
 * A seleção de uma UF não recalibra a escala — evita interpretações erradas.
 */
export function mapaCalorPorEstado(pontos:ReadonlyArray<SalesMapPoint>,canal:SalesChannel,semCidade:ReadonlyArray<MovimentoPorUf>=[]):ResumoCalorEstados {
 const porUf:Record<string,number>={};
 for(const p of pontos){
  const volume=vendasNoCanal(p,canal);
  if(volume>0 && Number.isFinite(volume))porUf[p.uf]=(porUf[p.uf]??0)+volume;
 }
 for(const [uf,volume] of Object.entries(movimentoSemCidade(semCidade,canal)))porUf[uf]=(porUf[uf]??0)+volume;
 let pico=0,estadoPico:string|null=null,total=0;
 for(const uf of Object.keys(porUf).sort()){
  const volume=porUf[uf];total+=volume;
  if(volume>pico){pico=volume;estadoPico=uf;}
 }
 return {porUf,pico,estadoPico,total};
}
