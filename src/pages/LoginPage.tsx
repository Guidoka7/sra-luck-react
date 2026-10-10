import { FormEvent, useEffect, useState } from "react";
import { apiJson } from "../lib/api";
import { limparCacheCliente } from "../lib/clienteAgenda";
import { dataNascimentoValida } from "../../worker/app-access";
import { LogoDestaque } from "@/components/cliente/LogoDestaque";
import { CampoDataNascimento } from "@/components/cliente/CampoDataNascimento";

function formatCpf(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  return digits.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}
function paraIso(value:string){const m=value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);if(!m)return null;const iso=`${m[3]}-${m[2]}-${m[1]}`;return dataNascimentoValida(iso)?iso:null}

type ConfigPublica = { whatsappContato?: string | null; appPinHabilitado?: boolean; appLocalizacaoHabilitada?: boolean; appLocalizacaoObrigatoria?: boolean };
type Cidade = { codigo: number; nome: string };
type OnboardingState = { necessitaPin: boolean; localizacaoHabilitada: boolean; localizacaoObrigatoria: boolean };
const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");


export function LoginPage() {
  const[cpf,setCpf]=useState("");const[nascimento,setNascimento]=useState("");const[loading,setLoading]=useState(false);const[erro,setErro]=useState<string|null>(null);const[whatsappContato,setWhatsappContato]=useState("");

  // Já logada (ex.: abriu o app pelo endereço do site ou voltou pelo histórico):
  // vai direto para a área da cliente. Sem sessão, nenhum dado local de uma
  // cliente anterior deve sobreviver.
  const [flags,setFlags]=useState<ConfigPublica>({});
  const [pin,setPin]=useState("");
  const [pinConfirmacao,setPinConfirmacao]=useState("");
  const [onboarding,setOnboarding]=useState<OnboardingState|null>(null);
  const [uf,setUf]=useState("");
  const [cidade,setCidade]=useState("");
  const [cidades,setCidades]=useState<Cidade[]>([]);
  const [carregandoCidades,setCarregandoCidades]=useState(false);
  const[verificando,setVerificando]=useState(true);
  useEffect(()=>{let ativo=true;fetch("/api/cliente/session",{cache:"no-store",credentials:"same-origin"}).then(r=>r.ok?r.json():{}).then((data:{autenticado?:boolean})=>{if(!ativo)return;if(data.autenticado===true){window.history.replaceState({},"","/agenda");window.dispatchEvent(new Event("app:navigate"));return}limparCacheCliente();setVerificando(false)}).catch(()=>{if(ativo){limparCacheCliente();setVerificando(false)}});return()=>{ativo=false}},[]);

  useEffect(()=>{let ativo=true;apiJson<ConfigPublica>("/api/cliente/config-publica").then(data=>{if(ativo){setWhatsappContato(data.whatsappContato||"");setFlags(data)}}).catch(()=>{});return()=>{ativo=false}},[]);

  async function submit(event:FormEvent){
    event.preventDefault();if(loading)return;
    const iso=paraIso(nascimento);
    if(cpf.replace(/\D/g,"").length!==11||!iso){setErro("Confira o CPF e a data de nascimento.");return}
    setErro(null);setLoading(true);
    try{
      const result=await apiJson<{onboarding?:boolean;necessitaPin?:boolean;localizacaoHabilitada?:boolean;localizacaoObrigatoria?:boolean}>("/api/cliente/auth",{
        method:"POST",body:JSON.stringify({cpf,dataNascimento:iso,pin:pin||undefined})
      });
      if(result.onboarding){
        setOnboarding({necessitaPin:Boolean(result.necessitaPin),localizacaoHabilitada:Boolean(result.localizacaoHabilitada),localizacaoObrigatoria:Boolean(result.localizacaoObrigatoria)});
        setPin("");return;
      }
      window.history.replaceState({},"","/agenda");window.dispatchEvent(new Event("app:navigate"));
    }catch(error){setErro(error instanceof Error?error.message:"Não foi possível confirmar seus dados.")}
    finally{setLoading(false)}
  }
  async function escolherUf(valor:string){
    setUf(valor);setCidade("");setCidades([]);
    if(!valor)return;
    setCarregandoCidades(true);setErro(null);
    try{
      const cidades=await apiJson<{cidades:Cidade[]}>("/api/cliente/localidades?uf="+encodeURIComponent(valor));
      setCidades(cidades.cidades||[]);
    }catch{setErro("Não foi possível carregar as cidades. Tente novamente.");}
    finally{setCarregandoCidades(false)}
  }
  async function concluirCadastro(event:FormEvent){
    event.preventDefault();if(!onboarding||loading)return;
    if(onboarding.necessitaPin&&(!/^\d{6}$/.test(pin)||pin!==pinConfirmacao)){setErro("Crie e confirme um PIN de seis dígitos.");return}
    if(onboarding.localizacaoObrigatoria&&(!uf||!cidade)){setErro("Selecione seu estado e sua cidade.");return}
    setErro(null);setLoading(true);
    try{
      await apiJson("/api/cliente/onboarding",{method:"POST",body:JSON.stringify({
        ...(onboarding.necessitaPin?{pin,confirmarPin:pinConfirmacao}:{}),
        ...(uf&&cidade?{uf,municipioIbge:Number(cidade)}:{})
      })});
      window.history.replaceState({},"","/agenda");window.dispatchEvent(new Event("app:navigate"));
    }catch(error){setErro(error instanceof Error?error.message:"Não foi possível concluir seu cadastro.");}
    finally{setLoading(false)}
  }

  const whatsappNumero=whatsappContato.replace(/\D/g,"");
  const whatsappHref=whatsappNumero?`https://wa.me/${whatsappNumero}?text=${encodeURIComponent("Olá! Preciso de ajuda para acessar minha área de cliente da Sra. Luck.")}`:"";

  if(verificando)return <main className="client-app min-h-[100dvh]" aria-busy="true"><div className="mobile-app-frame min-h-[100dvh]" /></main>;

  return <main className="client-app min-h-[100dvh]">
    <div className="mobile-app-frame">
      <form onSubmit={onboarding?concluirCadastro:submit} className="relative flex min-h-[100dvh] flex-col justify-between bg-[#FBF7F5] px-7 pb-[30px] pt-16">
        <div className="pointer-events-none absolute -right-[50px] -top-10 h-[220px] w-[220px] rounded-full bg-[#F7E9E7] opacity-85" />
        <div className="relative"><div className="flex flex-col items-center gap-[18px]"><LogoDestaque alt="Sra. Luck — Cirurgia Programada"/><div className="text-[11px] font-normal uppercase tracking-[.16em] text-[#9A8C88]">Seu sonho, sua jornada.</div></div></div>

        <div className="relative flex flex-col gap-[14px]">
          {onboarding&&<div className="mb-2 rounded-[14px] border border-[#E1D4D0] bg-white p-4 text-center">
            <div className="text-[10px] uppercase tracking-[.16em] text-[#A87C75]">Cadastro inicial seguro</div>
            <h1 className="mt-2 text-[20px] text-[#6B1F2E]">Personalize seu acesso</h1>
            <p className="mt-1 text-[12px] leading-5 text-[#83716E]">Esta etapa configura sua segurança e sua cidade de origem. Os dados ficam vinculados ao seu cadastro.</p>
          </div>}
          {!onboarding&&<>
          <label className="flex flex-col gap-[7px]"><span className="text-[11px] uppercase tracking-[.1em] text-[#9A8C88]">CPF</span><input value={cpf} onChange={e=>setCpf(formatCpf(e.target.value))} placeholder="000.000.000-00" inputMode="numeric" autoComplete="username" className="w-full rounded-[14px] border border-[#E6DAD6] bg-white px-4 py-[15px] text-[16px] text-[#2E2422] outline-none focus:border-[#6B1F2E]" required/></label>
          <CampoDataNascimento value={nascimento} onChange={setNascimento}/>
          {flags.appPinHabilitado&&<label className="flex flex-col gap-[7px]">
            <span className="text-[11px] uppercase tracking-[.1em] text-[#9A8C88]">PIN (se já cadastrado)</span>
            <input type="password" value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,"").slice(0,6))} inputMode="numeric" autoComplete="off" maxLength={6} placeholder="••••••" className="w-full rounded-[14px] border border-[#E6DAD6] bg-white px-4 py-[15px] text-[16px] text-[#2E2422] outline-none focus:border-[#6B1F2E]"/>
          </label>}
          </>}
          {onboarding&&<div className="flex flex-col gap-4">
           {onboarding.necessitaPin&&<>
             <label className="flex flex-col gap-[7px]"><span className="text-[11px] uppercase tracking-[.1em] text-[#9A8C88]">Criar PIN de segurança</span>
               <input type="password" value={pin} inputMode="numeric" maxLength={6} autoComplete="new-password" onChange={e=>setPin(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="6 dígitos" className="rounded-[14px] border border-[#E6DAD6] bg-white px-4 py-3 text-[#2E2422]" required/>
             </label>
             <label className="flex flex-col gap-[7px]"><span className="text-[11px] uppercase tracking-[.1em] text-[#9A8C88]">Confirmar PIN</span>
               <input type="password" value={pinConfirmacao} inputMode="numeric" maxLength={6} autoComplete="new-password" onChange={e=>setPinConfirmacao(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="Repita os 6 dígitos" className="rounded-[14px] border border-[#E6DAD6] bg-white px-4 py-3 text-[#2E2422]" required/>
             </label>
           </>}
           {onboarding.localizacaoHabilitada&&<>
            <label className="flex flex-col gap-[7px]"><span className="text-[11px] uppercase tracking-[.1em] text-[#9A8C88]">Estado (UF){onboarding.localizacaoObrigatoria?" *":""}</span>
              <select value={uf} onChange={e=>void escolherUf(e.target.value)} required={onboarding.localizacaoObrigatoria} className="rounded-[14px] border border-[#E6DAD6] bg-white px-4 py-3 text-[#2E2422]">
               <option value="">Selecione seu estado</option>{UFS.map(e=><option key={e} value={e}>{e}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-[7px]"><span className="text-[11px] uppercase tracking-[.1em] text-[#9A8C88]">Cidade{onboarding.localizacaoObrigatoria?" *":""}</span>
              <select value={cidade} onChange={e=>setCidade(e.target.value)} required={onboarding.localizacaoObrigatoria} disabled={!uf||carregandoCidades} className="rounded-[14px] border border-[#E6DAD6] bg-white px-4 py-3 text-[#2E2422] disabled:opacity-60">
               <option value="">{carregandoCidades?"Carregando cidades…":"Selecione sua cidade"}</option>
               {cidades.map(e=><option key={e.codigo} value={e.codigo}>{e.nome}</option>)}
              </select>
            </label>
           </>}
          </div>}
          {erro&&<div role="alert" className="flex items-start gap-[9px] rounded-[12px] border border-[#F0D3D1] bg-[#FBEBEA] px-[14px] py-3"><span className="mt-[6px] h-[6px] w-[6px] flex-none rounded-full bg-[#B3342E]"/><div><div className="text-[13px] font-medium text-[#8F2A25]">Dados inválidos</div><div className="text-[12px] font-light leading-[1.45] text-[#A4635F]">{erro}</div></div></div>}
          <button disabled={loading} type="submit" className="mt-[6px] w-full rounded-[14px] border-0 bg-[#6B1F2E] p-4 text-[15px] font-medium tracking-[.04em] text-[#FBF7F5] transition active:scale-[.99] disabled:opacity-50">{loading?"Validando…":onboarding?"Concluir cadastro":"Acessar minha área"}</button>
          <div className="pt-[2px] text-center text-[12.5px] font-light text-[#9A8C88]">{whatsappHref?<a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="font-medium text-[#6B1F2E] underline decoration-[#C9A9B0] underline-offset-[3px] transition hover:text-[#541724] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6B1F2E]/30">Precisa de ajuda para acessar?</a>:<span>Precisa de ajuda para acessar?</span>}</div>
        </div>

        <div className="flex items-center justify-center gap-2 text-[11px] font-light tracking-[.06em] text-[#B3A6A2]"><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.1"><rect x="3" y="7" width="10" height="7" rx="2"/><path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7"/></svg>Seus dados protegidos com segurança.</div>
      </form>
    </div>
  </main>;
}
