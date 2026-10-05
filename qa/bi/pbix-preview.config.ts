import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
// Ambiente de QA isolado. Não é usado pelo build/deploy do produto.
export default defineConfig({
 plugins:[react(),{name:'bi-qa-readonly-api',configureServer(server){server.middlewares.use((request,response,next)=>{
  if(!request.url?.startsWith('/api/admin/bi/'))return next();
  response.setHeader('Content-Type','application/json');response.setHeader('Cache-Control','no-store');
  if(request.url.startsWith('/api/admin/bi/overview'))return response.end(JSON.stringify({source:'rd_station',scope:'company_commercial',collection:{state:'not_configured',lastSyncedAt:null,historicalComplete:false},metrics:null}));
  if(request.url.startsWith('/api/admin/bi/records'))return response.end(JSON.stringify({records:[],nextCursor:null,sourceConfigured:false,mappingVersion:null,scanned:0}));
  response.statusCode=404;response.end(JSON.stringify({erro:'Rota ausente no QA.'}));
 });}}],
 resolve:{alias:{'@':path.resolve('src'),'next/navigation':path.resolve('src/shims/next-navigation.ts'),'next/link':path.resolve('src/shims/next-link.tsx')}},server:{host:'127.0.0.1',port:5189,strictPort:true},
});
