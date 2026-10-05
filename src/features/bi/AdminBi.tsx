import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, BarChart3, CalendarDays, ChevronDown, Clock3, Database, Filter, Info, LogOut, Maximize2, Minimize2, Moon, PanelLeftClose, PanelLeftOpen, RefreshCw, Sun, X } from 'lucide-react';
import { useTheme } from '@/components/ui/ThemeProvider';
import type { BiOverview } from './bi-contract';
import LegacyAdminBi from './LegacyAdminBi';
import { PBIX_REPORT, REPORT_PAGES, EMPTY_FILTERS, reportLocation, reportUrl, type RecordFilters } from './report-contract';
import { BiRecordsPanel } from './BiRecordsPanel';
import { PbixCanvas } from './PbixCanvas';
import { BiDialog } from './BiDialog';
import { BiFilterSelect } from './BiFilterSelect';
import styles from './AdminBi.module.css';
import extra from './PbixWorkspace.module.css';

type SavedView = { name: string; url: string };
const BOOKMARK_KEY='sra-luck.bi.views.v1';
function readViews(): SavedView[] {
 try { const stored=JSON.parse(localStorage.getItem(BOOKMARK_KEY) || '[]'); return Array.isArray(stored)?stored.filter(v => typeof v?.name==='string' && typeof v?.url==='string' && v.url.startsWith('/admin/power-bi?')).slice(0,20):[]; } catch { return []; }
}

export default function AdminBi() {
 const [search,setSearch]=useState(window.location.search);
 useEffect(() => { const sync=()=>setSearch(window.location.search); window.addEventListener('popstate',sync);window.addEventListener('app:navigate',sync); return ()=>{window.removeEventListener('popstate',sync);window.removeEventListener('app:navigate',sync);}; },[]);
 if (new URLSearchParams(search).has('area')) return <LegacyAdminBi/>;
 return <PbixWorkspace search={search} onSearch={setSearch}/>;
}

function PbixWorkspace({search,onSearch}:{search:string;onSearch:(search:string)=>void}) {
 const router=useRouter(); const {theme,toggleTheme}=useTheme();
 const location=reportLocation(search); const page=PBIX_REPORT.pages.find(p=>p.id===location.page)!;
 const [revision,setRevision]=useState(0); const [overview,setOverview]=useState<BiOverview|null>(null);
 const [loading,setLoading]=useState(true); const [error,setError]=useState('');
 const [pagesOpen,setPagesOpen]=useState(true); const [filtersOpen,setFiltersOpen]=useState(false); const [focus,setFocus]=useState(false); const [signingOut,setSigningOut]=useState(false);
 const [views,setViews]=useState(readViews); const [saving,setSaving]=useState(false); const [name,setName]=useState(''); const [saveError,setSaveError]=useState('');
 const [draft,setDraft]=useState<RecordFilters>(location.filters);
 useEffect(()=>setDraft(reportLocation(search).filters),[search]);
 useEffect(()=>{
  const controller=new AbortController();setLoading(true);setError('');
  fetch('/api/admin/bi/overview',{cache:'no-store',signal:controller.signal}).then(async r=>{const data=await r.json();if(!r.ok)throw new Error(data.erro || 'Não foi possível consultar o BI.');if(data.source!=='rd_station' || data.scope!=='company_commercial')throw new Error('A versão da API não corresponde ao relatório.');return data as BiOverview;}).then(data=>{if(!controller.signal.aborted)setOverview(data);}).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Falha ao consultar o BI.');}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return ()=>controller.abort();
 },[revision]);
 function navigate(next:ReturnType<typeof reportLocation>) { const url=reportUrl(next);window.history.pushState({},'',url);onSearch(new URL(url,window.location.origin).search); }
 function saveView(event:React.FormEvent) {
  event.preventDefault(); const title=name.trim(); if(!title)return;
  const next=[{name:title.slice(0,60),url:reportUrl(location)},...views.filter(v=>v.name!==title)].slice(0,20);
  try {localStorage.setItem(BOOKMARK_KEY,JSON.stringify(next));setViews(next);setSaving(false);setName('');setSaveError('');} catch {setSaveError('Não foi possível salvar nesta sessão do navegador.');}
 }
 function removeView(index:number) { const next=views.filter((_,i)=>i!==index);try {localStorage.setItem(BOOKMARK_KEY,JSON.stringify(next));setViews(next);}catch{setSaveError('Não foi possível remover a visão salva.');} }
 async function logout() {setSigningOut(true);try{await fetch('/api/admin/logout',{method:'POST',credentials:'same-origin'});}finally{router.replace('/admin/login');}}
 const labels={not_configured:'Conexão pendente',configured:'Aguardando carga',receiving:'Recebendo dados',paused:'Coleta pausada',received_unvalidated:'Carga recebida · em conferência'};
 const collectionLabel=overview?labels[overview.collection.state]:'Verificando coleta';
 const showPages=pagesOpen&&!focus;const showFilters=filtersOpen&&!focus;
 const activeFilters=Object.keys(location.filters).filter(key=>location.filters[key as keyof RecordFilters]!==EMPTY_FILTERS[key as keyof RecordFilters]).length;
 const setFilter=(key:keyof RecordFilters,value:string)=>setDraft(old=>({...old,[key]:value}));
 return <div className={styles.workspace} data-theme={theme}>
  <a href="#bi-report" className={styles.skipLink}>Ir para o relatório</a>
  <header className={styles.appBar}><div className={styles.product}><span className={styles.productIcon}><BarChart3 size={22}/></span><h1>Power BI</h1><span className={styles.appDivider}/><span className={styles.company}>Sra. Luck</span></div><div className={styles.appActions}>
   <Link href="/admin" className={styles.backLink}><ArrowLeft size={15}/><span>Voltar ao Admin</span></Link>
   <button type="button" onClick={toggleTheme} aria-label={theme==='dark'?'Usar tema claro':'Usar tema escuro'}>{theme==='dark'?<Sun size={17}/>:<Moon size={17}/>}</button>
   <button type="button" onClick={logout} disabled={signingOut} aria-label="Sair da conta"><LogOut size={17}/></button>
  </div></header>
  <div className={styles.commandBar}><div className={styles.breadcrumb}><span>Relatórios</span><span>/</span><b>{page.label}</b><span className={styles.readOnly}>Leitura</span></div><div className={styles.commands}>
   <button type="button" disabled={loading} onClick={()=>setRevision(v=>v+1)} title="Consulta os dados recebidos; não inicia sincronização"><RefreshCw size={15} className={loading?styles.spin:undefined}/><span>Verificar dados</span></button>
   <button type="button" onClick={()=>setSaving(true)}>Salvar visão</button>
   <button type="button" aria-pressed={focus} onClick={()=>setFocus(v=>!v)}>{focus?<Minimize2 size={15}/>:<Maximize2 size={15}/>}<span>{focus?'Sair do foco':'Modo foco'}</span></button>
   <button type="button" aria-expanded={showFilters} aria-controls="bi-filters" onClick={()=>{setFiltersOpen(!showFilters);setFocus(false);}}><Filter size={15}/><span>Filtros{activeFilters?` (${activeFilters})`:''}</span></button>
  </div></div>
  <div className={`${styles.body} ${showPages?styles.withPages:''} ${showFilters?styles.withFilters:''}`}>
   {showPages&&<aside className={styles.pages} id="bi-pages" aria-label="Páginas do relatório"><div className={styles.pagesTitle}><span>PÁGINAS DO RELATÓRIO</span><button type="button" aria-label="Recolher páginas" onClick={()=>setPagesOpen(false)}><PanelLeftClose size={16}/></button></div>
    <nav>{REPORT_PAGES.map((item,index)=><button type="button" key={item.id} aria-current={page.id===item.id?'page':undefined} onClick={()=>navigate({...location,page:item.id,tab:'report'})}><BarChart3 size={17}/><span>{item.label}</span><small>{String(index+1).padStart(2,'0')}</small></button>)}</nav>
    <Link href="/admin/power-bi?area=geral" className={extra.legacyLink}>Análises comerciais existentes</Link>
    {views.length>0&&<details className={extra.savedViews}><summary>Visões salvas ({views.length})</summary>{views.map((view,index)=><div key={`${view.name}-${index}`}><button type="button" onClick={()=>navigate(reportLocation(new URL(view.url,window.location.origin).search))}>{view.name}</button><button type="button" aria-label={`Excluir visão ${view.name}`} onClick={()=>removeView(index)}><X size={13}/></button></div>)}</details>}
    {saveError&&<p role="alert">{saveError}</p>}
    <div className={styles.dataset}><span className={styles.datasetIcon}><Database size={19}/></span><strong>RD Station CRM</strong><span>Base de dados do BI</span><p><i/>{collectionLabel}</p></div><div className={styles.pagesFooter}>SRA. LUCK <span>INTELIGÊNCIA DE NEGÓCIOS</span></div>
   </aside>}
   <main className={styles.report} id="bi-report" tabIndex={-1}><section className={styles.reportHeader}><div className={styles.reportTitle}>{!showPages&&<button type="button" aria-label="Mostrar páginas do relatório" onClick={()=>{setPagesOpen(true);setFocus(false);}}><PanelLeftOpen size={19}/></button>}<div><span className={styles.eyebrow}>RELATÓRIOS / {page.hidden?'DETALHAMENTO':String(REPORT_PAGES.findIndex(p=>p.id===page.id)+1).padStart(2,'0')}</span><h2>{page.label}</h2><p>Indicadores e análises do relatório original, no ambiente Sra. Luck.</p></div></div>
    <button type="button" className={styles.period} onClick={()=>{setFiltersOpen(true);setFocus(false);}} aria-label="Editar período de análise"><CalendarDays size={16}/><span>{location.filters.start||location.filters.end?`${location.filters.start||'Início'} — ${location.filters.end||'Hoje'}`:'Selecionar período'}</span><ChevronDown size={14}/></button>
   </section>
   <div className={extra.tabs} role="tablist" aria-label="Visualização"><button role="tab" type="button" aria-selected={location.tab==='report'} aria-controls="bi-view" onClick={()=>navigate({...location,tab:'report'})}>Relatório</button><button role="tab" type="button" aria-selected={location.tab==='records'} aria-controls="bi-view" onClick={()=>navigate({...location,tab:'records'})}>Registros do CRM</button></div>
   {loading?<section className={styles.state} role="status"><RefreshCw size={25} className={styles.spin}/><h3>Verificando disponibilidade…</h3></section>:error?<section className={styles.state} role="alert"><Info size={25}/><h3>Não foi possível consultar o BI</h3><p>{error}</p><button type="button" onClick={()=>setRevision(v=>v+1)}>Tentar novamente</button></section>:<div id="bi-view" role="tabpanel">
    {location.tab==='report'?<PbixCanvas page={page} collectionLabel={collectionLabel} onNavigate={id=>navigate({...location,page:id,tab:'report'})}/>:<BiRecordsPanel location={location} revision={revision} onNavigate={navigate}/>}
   </div>}
   <footer className={styles.reportFooter}><span>{page.hidden?'Detalhamento':`Página ${REPORT_PAGES.findIndex(p=>p.id===page.id)+1} de ${REPORT_PAGES.length}`}<i/>{page.label}</span><span><Clock3 size={13}/>{collectionLabel}</span></footer>
  </main>
  {showFilters&&<aside className={styles.filters} id="bi-filters" aria-label="Filtros do relatório"><header><h2><Filter size={17}/>Filtros</h2><button type="button" aria-label="Fechar filtros" onClick={()=>setFiltersOpen(false)}><X size={17}/></button></header><p>Os recortes abaixo filtram os registros recebidos do CRM. Os indicadores aguardam homologação.</p>
   <form className={extra.filterForm} onSubmit={event=>{event.preventDefault();navigate({...location,tab:'records',filters:draft});}}>
    <label>Data inicial<input type="date" value={draft.start} onChange={e=>setFilter('start',e.target.value)}/></label><label>Data final<input type="date" value={draft.end} min={draft.start||undefined} onChange={e=>setFilter('end',e.target.value)}/></label>
    <label>Referência temporal<select value={draft.dateField} onChange={e=>setFilter('dateField',e.target.value)}><option value="created_at">Entrada / criação</option><option value="closed_at">Fechamento</option><option value="starts_at">Início da reunião</option><option value="due_date">Vencimento da atividade</option><option value="completed_at">Conclusão da atividade</option></select></label>
    <div className={extra.calendarFilters}><label>Ano<input type="number" min="1900" max="9999" placeholder="Todos" value={draft.year} onChange={e=>setFilter('year',e.target.value)}/></label><label>Mês<select value={draft.month} onChange={e=>setFilter('month',e.target.value)}><option value="">Todos</option>{Array.from({length:12},(_,i)=><option key={i+1} value={i+1}>{new Intl.DateTimeFormat('pt-BR',{month:'short',timeZone:'UTC'}).format(new Date(Date.UTC(2026,i,1)))}</option>)}</select></label><label>Dia<input type="number" min="1" max="31" placeholder="Todos" value={draft.day} onChange={e=>setFilter('day',e.target.value)}/></label></div>
    {([['pipeline','pipelines','Funil'],['stage','stages','Etapa'],['source','sources','Origem'],['campaign','campaigns','Campanha'],['owner','users','Responsável']] as const).map(([key,entity,label])=><BiFilterSelect key={key} entity={entity} label={label} value={draft[key]} onChange={value=>setDraft(old=>({...old,[key]:value,...(key==='pipeline'?{stage:''}:{})}))}/>)}
    <label>Situação registrada no CRM<input value={draft.status} maxLength={160} onChange={e=>setFilter('status',e.target.value)}/></label>
    <label>Buscar nome ou ID<input value={draft.search} maxLength={100} onChange={e=>setFilter('search',e.target.value)}/></label><button type="submit" className={extra.primaryButton}>Aplicar aos registros</button><button type="button" onClick={()=>{setDraft({...EMPTY_FILTERS});navigate({...location,filters:{...EMPTY_FILTERS}});}}>Limpar filtros</button>
   </form><div className={styles.filterFoot}><Database size={15}/><span>Fonte de dados<br/><b>RD Station CRM</b></span></div>
  </aside>}
 </div>
 {saving&&<BiDialog label="Salvar visão" onClose={()=>setSaving(false)}><h2 id="bi-save-title">Salvar visão</h2><p>A página e os filtros ficarão salvos neste navegador.</p><form onSubmit={saveView}><label>Nome da visão<input required maxLength={60} value={name} onChange={e=>setName(e.target.value)}/></label>{saveError&&<p role="alert">{saveError}</p>}<div><button type="button" onClick={()=>setSaving(false)}>Cancelar</button><button type="submit" className={extra.primaryButton}>Salvar</button></div></form></BiDialog>}
 </div>;
}
