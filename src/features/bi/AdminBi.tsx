import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, BarChart3, CalendarDays, Clock3, Database, LogOut, Maximize2, Minimize2, Moon, PanelLeftClose, PanelLeftOpen, Sun, X } from 'lucide-react';
import { useTheme } from '@/components/ui/ThemeProvider';
import LegacyAdminBi from './LegacyAdminBi';
import { PBIX_REPORT, REPORT_PAGES, reportLocation, reportUrl } from './report-contract';
import { BiRecordsPanel } from './BiRecordsPanel';
import { PbixCanvas } from './PbixCanvas';
import { BiDialog } from './BiDialog';
import { PBIX_HISTORY } from './pbix-history';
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
 const [pagesOpen,setPagesOpen]=useState(true); const [focus,setFocus]=useState(false); const [signingOut,setSigningOut]=useState(false);
 const [views,setViews]=useState(readViews); const [saving,setSaving]=useState(false); const [name,setName]=useState(''); const [saveError,setSaveError]=useState('');
 function navigate(next:ReturnType<typeof reportLocation>) { const url=reportUrl(next);window.history.pushState({},'',url);onSearch(new URL(url,window.location.origin).search); }
 function saveView(event:React.FormEvent) {
  event.preventDefault(); const title=name.trim(); if(!title)return;
  const next=[{name:title.slice(0,60),url:reportUrl(location)},...views.filter(v=>v.name!==title)].slice(0,20);
  try {localStorage.setItem(BOOKMARK_KEY,JSON.stringify(next));setViews(next);setSaving(false);setName('');setSaveError('');} catch {setSaveError('Não foi possível salvar nesta sessão do navegador.');}
 }
 function removeView(index:number) { const next=views.filter((_,i)=>i!==index);try {localStorage.setItem(BOOKMARK_KEY,JSON.stringify(next));setViews(next);}catch{setSaveError('Não foi possível remover a visão salva.');} }
 async function logout() {setSigningOut(true);try{await fetch('/api/admin/logout',{method:'POST',credentials:'same-origin'});}finally{router.replace('/admin/login');}}
 const showPages=pagesOpen&&!focus;
 const snapshotLabel=`PBIX histórico · ${PBIX_HISTORY.capturedLabel}`;
 return <div className={styles.workspace} data-theme={theme}>
  <a href="#bi-report" className={styles.skipLink}>Ir para o relatório</a>
  <header className={styles.appBar}><div className={styles.product}><span className={styles.productIcon}><BarChart3 size={22}/></span><h1>Power BI</h1><span className={styles.appDivider}/><span className={styles.company}>Sra. Luck</span></div><div className={styles.appActions}>
   <Link href="/admin" className={styles.backLink}><ArrowLeft size={15}/><span>Voltar ao Admin</span></Link>
   <button type="button" onClick={toggleTheme} aria-label={theme==='dark'?'Usar tema claro':'Usar tema escuro'}>{theme==='dark'?<Sun size={17}/>:<Moon size={17}/>}</button>
   <button type="button" onClick={logout} disabled={signingOut} aria-label="Sair da conta"><LogOut size={17}/></button>
  </div></header>
  <div className={styles.commandBar}><div className={styles.breadcrumb}><span>Relatórios</span><span>/</span><b>{page.label}</b><span className={styles.readOnly}>Histórico</span></div><div className={styles.commands}>
   <button type="button" onClick={()=>setSaving(true)}>Salvar visão</button>
   <button type="button" aria-pressed={focus} onClick={()=>setFocus(v=>!v)}>{focus?<Minimize2 size={15}/>:<Maximize2 size={15}/>}<span>{focus?'Sair do foco':'Modo foco'}</span></button>
  </div></div>
  <div className={`${styles.body} ${showPages?styles.withPages:''}`}>
   {showPages&&<aside className={styles.pages} id="bi-pages" aria-label="Páginas do relatório"><div className={styles.pagesTitle}><span>PÁGINAS DO RELATÓRIO</span><button type="button" aria-label="Recolher páginas" onClick={()=>setPagesOpen(false)}><PanelLeftClose size={16}/></button></div>
    <nav>{REPORT_PAGES.map((item,index)=><button type="button" key={item.id} aria-current={page.id===item.id?'page':undefined} onClick={()=>navigate({...location,page:item.id,tab:'report'})}><BarChart3 size={17}/><span>{item.label}</span><small>{String(index+1).padStart(2,'0')}</small></button>)}</nav>
    <Link href="/admin/power-bi?area=geral" className={extra.legacyLink}>Análises comerciais existentes</Link>
    {views.length>0&&<details className={extra.savedViews}><summary>Visões salvas ({views.length})</summary>{views.map((view,index)=><div key={`${view.name}-${index}`}><button type="button" onClick={()=>navigate(reportLocation(new URL(view.url,window.location.origin).search))}>{view.name}</button><button type="button" aria-label={`Excluir visão ${view.name}`} onClick={()=>removeView(index)}><X size={13}/></button></div>)}</details>}
    {saveError&&<p role="alert">{saveError}</p>}
    <div className={styles.dataset}><span className={styles.datasetIcon}><Database size={19}/></span><strong>{PBIX_HISTORY.fileName}</strong><span>{PBIX_HISTORY.modeLabel} · {PBIX_HISTORY.capturedLabel}</span><p><i/>Modo de teste sem atualização automática</p></div><div className={styles.pagesFooter}>SRA. LUCK <span>INTELIGÊNCIA DE NEGÓCIOS</span></div>
   </aside>}
   <main className={styles.report} id="bi-report" tabIndex={-1}><section className={styles.reportHeader}><div className={styles.reportTitle}>{!showPages&&<button type="button" aria-label="Mostrar páginas do relatório" onClick={()=>{setPagesOpen(true);setFocus(false);}}><PanelLeftOpen size={19}/></button>}<div><span className={styles.eyebrow}>RELATÓRIOS / {page.hidden?'DETALHAMENTO':String(REPORT_PAGES.findIndex(p=>p.id===page.id)+1).padStart(2,'0')}</span><h2>{page.label}</h2><p>Visualização organizada do histórico salvo no PBIX, sem depender das integrações atuais.</p></div></div>
    <div className={styles.period} aria-label="Base histórica"><CalendarDays size={16}/><span>Snapshot {PBIX_HISTORY.capturedLabel}</span></div>
   </section>
   <div className={extra.tabs} role="tablist" aria-label="Visualização"><button role="tab" type="button" aria-selected={location.tab==='report'} aria-controls="bi-view" onClick={()=>navigate({...location,tab:'report'})}>Relatório histórico</button><button role="tab" type="button" aria-selected={location.tab==='records'} aria-controls="bi-view" onClick={()=>navigate({...location,tab:'records'})}>Registros conectados</button></div>
   <div id="bi-view" role="tabpanel">{location.tab==='report'?<PbixCanvas page={page} collectionLabel={snapshotLabel} onNavigate={id=>navigate({...location,page:id,tab:'report'})}/>:<BiRecordsPanel location={location} revision={0} onNavigate={navigate}/>}</div>
   <footer className={styles.reportFooter}><span>{page.hidden?'Detalhamento':`Página ${REPORT_PAGES.findIndex(p=>p.id===page.id)+1} de ${REPORT_PAGES.length}`}<i/>{page.label}</span><span><Clock3 size={13}/>{location.tab==='report'?'Snapshot histórico · sem atualização automática':'Consulta das integrações atuais'}</span></footer>
  </main>
 </div>
 {saving&&<BiDialog label="Salvar visão" onClose={()=>setSaving(false)}><h2 id="bi-save-title">Salvar visão</h2><p>A página atual ficará salva neste navegador.</p><form onSubmit={saveView}><label>Nome da visão<input required maxLength={60} value={name} onChange={e=>setName(e.target.value)}/></label>{saveError&&<p role="alert">{saveError}</p>}<div><button type="button" onClick={()=>setSaving(false)}>Cancelar</button><button type="submit" className={extra.primaryButton}>Salvar</button></div></form></BiDialog>}
 </div>;
}
