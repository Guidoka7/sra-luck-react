export const MARKETING_MONTHS=["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];

export function parseMarketingMonth(value:string|null):number|null{
 if(value===null)return null;
 if(!/^(?:[1-9]|1[0-2])$/.test(value))return null;
 return Number(value);
}
export function marketingPeriodLabel(year:number|null,month:number|null=null):string{
 if(year===null)return "Todos os anos";
 return month===null?String(year):MARKETING_MONTHS[month-1]+" / "+year;
}
/** Half-open business-day interval; São Paulo is UTC-03 for the supported years. */
export function marketingPeriodRange(year:number,month:number|null=null){
 if(!Number.isInteger(year)||year<2020||year>2100||month!==null&&(!Number.isInteger(month)||month<1||month>12))throw new Error("Período inválido");
 const startMonth=month??1;
 const nextYear=month===null||month===12?year+1:year;
 const nextMonth=month===null||month===12?1:startMonth+1;
 const boundary=(y:number,m:number)=>`${y}-${String(m).padStart(2,"0")}-01T03:00:00Z`;
 return {inicio:boundary(year,startMonth),fim:boundary(nextYear,nextMonth)};
}
