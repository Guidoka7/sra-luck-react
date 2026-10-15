import type { MarketingMonth } from "../../../worker/marketing-annual";

export type CalendarDay = {
  iso:string; day:number; inMonth:boolean; receiptValue:number; receiptCount:number;
  confirmedValue:number; confirmedCount:number; overdueValue:number; overdueCount:number;
  eligibleCount:number; surgeriesCount:number;
};
export const WEEKDAYS=["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"] as const;
function civil(y:number,m:number,d:number){return new Date(Date.UTC(y,m,d));}
export function calendarDays(month:MarketingMonth):CalendarDay[]{
 const [y,m]=month.mes.split("-").map(Number);
 const startOffset=civil(y,m-1,1).getUTCDay();
 const length=Math.ceil((startOffset+civil(y,m,0).getUTCDate())/7)*7;
 const start=civil(y,m-1,1-startOffset);
 const output:CalendarDay[]=[];
 const lookup=new Map<string,CalendarDay>();
 for(let n=0;n<length;n++){
  const date=civil(start.getUTCFullYear(),start.getUTCMonth(),start.getUTCDate()+n);
  const iso=date.toISOString().slice(0,10);
  const day:CalendarDay={iso,day:date.getUTCDate(),inMonth:date.getUTCMonth()===m-1&&date.getUTCFullYear()===y,receiptValue:0,receiptCount:0,confirmedValue:0,confirmedCount:0,overdueValue:0,overdueCount:0,eligibleCount:0,surgeriesCount:0};
  output.push(day);lookup.set(iso,day);
 }
 for(const r of month.recebimentos){const d=lookup.get(r.data);if(!d?.inMonth)continue;
  if(r.situacao==="previsto"){d.receiptValue+=r.valor;d.receiptCount++;}
  else if(r.situacao==="confirmado"){d.confirmedValue+=r.valor;d.confirmedCount++;}
  else{d.overdueValue+=r.valor;d.overdueCount++;}
 }
 for(const e of month.solicitacoes){const d=lookup.get(e.data);if(d?.inMonth)d.eligibleCount++;}
 for(const s of month.cirurgias){const d=lookup.get(s.data);if(d?.inMonth)d.surgeriesCount++;}
 return output;
}
export function dailyEvents(month:MarketingMonth,day:string){
 return {receipts:month.recebimentos.filter(x=>x.data===day),eligibilities:month.solicitacoes.filter(x=>x.data===day),surgeries:month.cirurgias.filter(x=>x.data===day)};
}
export function firstRelevantDay(days:CalendarDay[],today:string):string{
 const inMonth=days.filter(d=>d.inMonth);
 const active=inMonth.filter(d=>d.receiptCount+d.confirmedCount+d.overdueCount+d.eligibleCount+d.surgeriesCount>0);
 return (active.find(d=>d.iso>=today)??active[0]??inMonth[0])?.iso??"";
}
export function localTodayBR():string{
 const parts=new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
 const partsMap=new Map(parts.map(p=>[p.type,p.value]));
 return [partsMap.get("year"),partsMap.get("month"),partsMap.get("day")].join("-");
}
