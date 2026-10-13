/* Runs only on the app origin. No customer identifiers, credentials or push
 * endpoints are displayed. Mutations require an explicit device-side click. */
(()=>{'use strict';
 const $=id=>document.getElementById(id);
 const prefix='sra-luck-pwa-';let registration=null,prompt=null,busy=false;
 const state=(id,value)=>{$(id).textContent=value};
 const standalone=()=>window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true;
 let installed=standalone();
 function installation(){
  $('install-button').disabled=busy||!prompt||installed||standalone();
  state('install-state',standalone()?'Executando como aplicativo instalado.':installed?'Instalação confirmada pelo navegador.':prompt?'Instalação disponível neste navegador.':'Se o navegador não oferecer instalação, use “Instalar aplicativo” no menu. No iPhone, abra no Safari e use Compartilhar → Adicionar à Tela de Início.');
 }
 window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();prompt=event;installation()});
 window.addEventListener('appinstalled',()=>{
  prompt=null;installed=true;
  // The same keys used by src/lib/pwaInstall.ts, written only on real browser proof.
  try{localStorage.setItem('sra-luck-pwa-installed-v2','true');localStorage.setItem('sra-luck-push-after-install','pending')}catch{}
  state('status','Instalação confirmada pelo navegador.');installation();
 });
 async function readSession(){
  try{
   const r=await fetch('/api/cliente/session',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(15000)});const data=await r.json();
   if(!r.ok){state('session-state','Sessão indisponível (HTTP '+r.status+'). Confira a configuração do backend.');return}
   if(typeof data.autenticado!=='boolean')throw Error('Contrato inválido');
   state('session-state',data.autenticado?(data.expiresAt?'Sessão autenticada. Expira em '+new Date(data.expiresAt).toLocaleString('pt-BR')+'.':'Sessão autenticada; este backend ainda não informa a expiração.'):'Sem sessão válida neste navegador. Entre novamente no aplicativo.');
  }catch{state('session-state','Não foi possível verificar a sessão no servidor.')}
 }
 async function read(){
  state('status','Consultando…');
  busy=true;$('refresh').disabled=true;$('update').disabled=true;$('clear').disabled=true;installation();
  try{
   try{
    const r=await fetch('/simulador-iphone-sw.js',{cache:'no-store',signal:AbortSignal.timeout(15000)});const type=r.headers.get('content-type')||'';
    if(!r.ok||!type.includes('javascript'))throw Error('Service Worker publicado não encontrado.');
    const script=await r.text(),version=script.match(/const CACHE\s*=\s*['"]([^'"]+)['"]/ )?.[1];
    state('version-state',version?'Versão de cache publicada: '+version:'Versão de cache não identificada no script.');
   }catch{state('version-state','Versão publicada indisponível. O registro e o cache locais continuam sendo consultados.')}
   if('serviceWorker' in navigator&&window.isSecureContext){
    registration=await navigator.serviceWorker.getRegistration('/agenda');
    if(!registration)registration=await navigator.serviceWorker.register('/simulador-iphone-sw.js',{scope:'/',updateViaCache:'none'});
    state('worker-state','Escopo: '+registration.scope+' · '+(registration.active?'Worker ativo':registration.installing?'Instalando Worker':'Worker aguardando ativação')+(registration.waiting?' · atualização aguardando ativação':''));
   }else{registration=null;state('worker-state','Service Worker indisponível. Use HTTPS em um navegador compatível.')}
   if('caches' in window){const keys=(await caches.keys()).filter(k=>k.startsWith(prefix));state('cache-state',keys.length?'Caches deste PWA: '+keys.join(', '):'Nenhum cache deste PWA armazenado.');$('clear').disabled=keys.length===0}
   else state('cache-state','Armazenamento de cache indisponível.');
   $('update').disabled=!registration;
   let subscription=false;
   if(registration&&'PushManager' in window){try{subscription=Boolean(await registration.pushManager.getSubscription())}catch{}}
   const permission='Notification' in window?Notification.permission:'unsupported';
   state('push-state','Permissão: '+({granted:'concedida',denied:'bloqueada',default:'ainda não solicitada',unsupported:'não suportada'}[permission])+' · '+(subscription?'Assinatura presente neste navegador. Registro e entrega devem ser conferidos no aplicativo.':'Sem assinatura neste navegador.'));
  }catch(error){state('status',error.message||'Falha ao consultar o dispositivo.');registration=null}
  finally{
   await readSession();
   if($('status').textContent==='Consultando…')state('status','Consulta concluída em '+new Date().toLocaleTimeString('pt-BR')+'.');
   busy=false;$('refresh').disabled=false;installation();
  }
 }
 $('refresh').addEventListener('click',read);
 $('update').addEventListener('click',async()=>{
  if(!registration||busy)return;$('update').disabled=true;
  try{await registration.update();await read();state('status',registration?.waiting?'Atualização encontrada. Feche e abra o aplicativo para carregá-la.':'Verificação de atualização concluída. Reabra o aplicativo para carregar os arquivos atuais.')}
  catch{state('status','Não foi possível buscar atualização.');$('update').disabled=!registration}
 });
 $('clear').addEventListener('click',async()=>{
  if(busy||!confirm('Limpar os arquivos em cache do PWA neste navegador? A próxima abertura precisa de conexão.'))return;
  $('clear').disabled=true;
  try{const keys=(await caches.keys()).filter(k=>k.startsWith(prefix));const deleted=await Promise.all(keys.map(k=>caches.delete(k)));await read();state('status',deleted.every(Boolean)?'Caches do PWA removidos e armazenamento relido.':'Parte do cache mudou durante a limpeza. Consulte novamente.')}
  catch{state('status','Falha ao limpar cache.');$('clear').disabled=false}
 });
 $('install-button').addEventListener('click',async()=>{
  if(!prompt||busy)return;const event=prompt;prompt=null;installation();
  try{await event.prompt();const choice=await event.userChoice;state('status',choice.outcome==='accepted'?'Instalação aceita; aguarde a confirmação do navegador.':'Instalação cancelada.')}
  catch{state('status','O navegador não concluiu a instalação. Use o menu de instalação.')}finally{installation()}
 });
 const focus=new URLSearchParams(location.search).get('controle');
 if(['version','worker','install','push','session'].includes(focus))$(focus).scrollIntoView?.({block:'start'});
 void read();
})();
