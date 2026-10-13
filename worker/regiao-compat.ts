/** Fallback exclusivo para a coluna opcional que ainda não foi migrada. */
export const colunaRegiaoAusente=(e:unknown):boolean=>{
 const v=e as {code?:unknown;message?:unknown;details?:unknown;hint?:unknown}|null;
 return !!v&&(v.code==="42703"||v.code==="PGRST204")&&[v.message,v.details,v.hint].some(x=>typeof x==="string"&&/\bregiao_origem\b/i.test(x));
};
export const semColunaRegiao=(fields:string)=>fields.split(",").filter(x=>x.trim()!=="regiao_origem").join(",");
