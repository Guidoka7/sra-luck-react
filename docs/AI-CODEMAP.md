# AI Codemap — Sra. Luck React

Objetivo: permitir que uma IA localize rapidamente onde investigar antes de alterar uma função.

Este mapa descreve o estado atual e a direção de organização. Ele deve ser atualizado conforme o runtime for sendo reorganizado.

## 1. Entradas principais

### Frontend

- `src/main.tsx` — entrada da SPA React e roteamento atual.
- `src/pages/` — páginas React do runtime migrado.
- `src/features/` — features novas/extraídas.
- `src/components/` — componentes compartilhados e componentes herdados/migrados.
- `src/styles/` e `src/app/globals.css` — estilos globais/legados ainda utilizados.
- `src/lib/` — clientes, utilitários e integrações compartilhadas.
- `src/types/` — tipos compartilhados.
- `src/shims/` — compatibilidade temporária com imports Next.

### Backend

- `worker/index.ts` — entrada e roteamento do Cloudflare Worker.
- `worker/admin-*.ts` — handlers administrativos atuais.
- `worker/client-*.ts` — handlers da cliente atuais.
- `worker/admin-finance.ts` — fluxos financeiros administrativos.
- `worker/admin-parcelas.ts` — gestão de parcelas.
- `worker/client-boletos.ts` — boletos/comprovantes da cliente.
- `worker/client-agenda.ts` — agenda da cliente; deve ser auditado contra a regra nova antes de evoluções.
- `worker/journey.ts` — jornada nova; evitar duplicação de regra com handlers antigos.
- `worker/integrations-core.ts` e providers relacionados — integrações/adapters.
- `worker/staff-*.ts` — domínio de colaboradores quando presente.

### Banco

- `supabase/` — migrations, schema, seed e scripts relacionados.
- Antes de alterar regra financeira/agenda, pesquisar RPCs, triggers, constraints e RLS relacionados.

### Preview/deploy

- `vite.config.ts` — frontend/Cloudflare Vite.
- `wrangler.jsonc` — Worker/SPA.
- `vercel.json` — Preview do frontend/Vercel.
- `api/` — adapters temporários para Preview Vercel; não confundir com backend definitivo.

## 2. Baseline histórica

Para função que existia antes da migração, consultar também:

`Guidoka7/sra-luck-pwa/main`

Áreas mais importantes:

- `src/app/agenda/page.tsx` — experiência principal da cliente;
- `src/components/cliente/TabBoletos.tsx` — experiência de boletos;
- `src/components/cliente/CalendarioAgendamento.tsx` — calendário dos termos;
- `src/components/cliente/CalendarioCirurgia.tsx` — calendário histórico de cirurgia;
- `src/app/admin/(painel)/agenda/` — agenda administrativa;
- `src/app/admin/(painel)/clientes/` — clientes;
- `src/app/admin/(painel)/pagamentos/` — pagamentos/comprovantes;
- `src/app/admin/(painel)/parcelas/` — gestão de carnê;
- `src/app/admin/(painel)/configuracoes/` — configurações;
- `src/app/admin/(painel)/notificacoes/` — central de notificações;
- `src/app/api/` — rotas históricas;
- `supabase/` — migrations/regras históricas.

## 3. Onde procurar por domínio

### Login cliente

Primeiro procurar:

- `src/pages/LoginPage.tsx`;
- `src/features/auth/`;
- `worker/index.ts`;
- handler de autenticação/sessão da cliente;
- `src/lib/session*`/equivalentes;
- baseline PWA: `src/app/login/page.tsx` e `/api/cliente/auth`.

Não alterar formato de data/sessão sem verificar compatibilidade com `clientes.data_nascimento` e cookie de sessão.

### Login/admin/autorização

Procurar:

- `src/pages/AdminLoginPage.tsx`;
- `src/features/auth/`;
- `worker/admin-auth.ts`;
- guard/sessão administrativa;
- permissões/RLS.

### Área da cliente

Procurar:

- `src/pages/AgendaPage.tsx`;
- `src/features/client/`;
- componentes de cliente herdados;
- `worker/client-agenda.ts`;
- `worker/client-boletos.ts`;
- `worker/journey.ts`;
- Início: `src/pages/client/HomeTab.tsx`, `src/components/cliente/home/` (carrossel, acesso rápido, institucional) e `src/styles/home-promo.css`;
- Mensagem do dia (cartão final da Início): 1 mensagem por data, igual para todas as clientes. Rotina diária `GET /api/cron/mensagem-do-dia` (Vercel Cron em `vercel.json`, 00:05 de Brasília; idempotente) em `worker/frase-do-dia.ts` chama o Gemini no máximo 1 vez e grava a candidata como `aguardando_aprovacao`; o app só lê status `pronta` em `GET /api/cliente/frase-do-dia`. A publicação exige ação humana pelo Admin/Dev Console (migration 089). Reserva: catálogo `src/lib/fraseDoDia.ts` ou última mensagem válida. Config por ambiente: `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_PROMPT`, `CRON_SECRET` (chave/modelo também em Admin → Integrações → Gemini, que tem o botão "Mensagem de hoje"). Cartão em `src/components/cliente/home/DisciplinaCard.tsx`. A tabela `frases_do_dia` (079) ficou sem uso.

Antes de redesenhar, comparar com `docs/PWA-FUNCTIONAL-BASELINE.md`.

### Boletos e parcelas

Procurar:

- componentes de boletos da cliente;
- `worker/client-boletos.ts`;
- `worker/admin-parcelas.ts`;
- APIs administrativas de pagamentos;
- tabelas `boletos`/parcelas e logs;
- migrations de gestão/numeração/suspensão no PWA e React.

Regra crítica: percentual operacional usa quantidade de parcelas pagas.

### Leitor de carnês (PDF/foto → parcelas)

- `src/lib/leitor-carne/` — núcleo puro (sem DOM/rede, usado no navegador, no Worker e nos testes):
  `tipos.ts` (contratos, códigos de alerta, `ProvedorLeituraDocumento`), `normalizadores.ts`
  (CPF, datas ISO, centavos), `febraban.ts` (linha digitável/código de barras, sugestões de OCR),
  `rotulos.ts` + `candidatos.ts` (rótulo + valor + posição + contexto), `segmentador.ts` (várias
  parcelas por folha), `parcela.ts`, `documento.ts`, `layouts.ts` (registro de parsers +
  fingerprint), `analise.ts` (sequência, anomalias, cliente), `confianca.ts`, `duplicidade.ts`,
  `revisao.ts` (estado da revisão humana), `leitor.ts` (orquestração).
- `src/features/leitor-carne/` — navegador: `intake.ts` (tipo por assinatura, SHA-256),
  `pdf.ts` (pdfjs legacy: texto com posição, renderização), `preprocessamento.ts` e `ocr.ts`
  (tesseract.js local em `/vendor/ocr`, copiado por `scripts/copiar-ocr.mjs`), `processador.ts`
  (pipeline com progresso/cancelamento), `importacao.ts` (folhas + lotes + importar),
  `LeitorCarneModal.tsx` (UI; aberto em `FinanceiroPanel` → "Ler carnê").
- `worker/admin-carne-leitor.ts` — `GET/POST /api/admin/clientes/:id/leitor-carne[/folhas|/importar]`
  (revalida tudo; `validarItens` é testável).
- `supabase/migration_078_leitor_carne_importacao.sql` — `carne_importacoes` +
  RPC `carne_importar_parcelas`.
- Testes: `src/lib/leitor-carne/*.test.ts` (normalizadores, cenários sintéticos, revisão,
  validação do servidor, OCR real sobre imagem sintética).

### Clientes e contratos

Procurar:

- páginas/componentes administrativos de Clientes;
- `worker/admin-api.ts`/handlers de clientes;
- tipos em `src/types/`;
- tabela `clientes` e futuras entidades de contrato/política.

Drawer único da cliente (Clientes, Financeiro e Central usam o mesmo componente):

- `src/components/admin/cliente-drawer/ClienteDrawer.tsx` — casca (abas Processo/Perfil/Financeiro/Jornada, status do contrato, rodapé por aba, modais V46 do processo);
- `src/components/admin/useClienteCadastro.ts` — estado e ações reais de Perfil + Financeiro (implementação única);
- `src/components/admin/cliente-drawer/{PerfilPanel,FinanceiroPanel,JornadaPanel}.tsx` — painéis compartilhados;
- `src/components/admin/cliente-drawer/drawerModel.ts` e `drawerFormat.ts` — regras puras de exibição (testadas em `drawerModel.test.ts`);
- `src/features/scheduling/ProcessoTab.tsx` — conteúdo V46 da aba Processo (etapa real vem de `/api/admin/central/cliente/:id`);
- `src/components/admin/lista/AdminLista.module.css` — padrão visual das listas de Clientes e Financeiro.

Não mudar significado de `valor_contrato` sem migration e compatibilidade explícita.

### Taxa administrativa

Procurar:

- `taxa_administrativa_percentual`;
- `custo_total`;
- geração/recalculo de parcelas;
- relatórios de receita;
- `worker/financeiro-calculos.ts` — implementação única da receita administrativa contida em um valor pago/previsto (usada pelo Financeiro e pela Visão geral).

Manter separado valor base/crédito de receita administrativa.

### Visão geral do Admin

Tela inicial do painel (`/admin/visao-geral`). Responde "o que exige ação agora?" — nenhum número é calculado no navegador.

- `src/features/admin/visao-geral/` — `VisaoGeralPage.tsx` (página), `FilaTrabalho.tsx`, `AgendaSemana.tsx`, `GraficoRecebimentos.tsx`; `destinos.ts` traduz cada área em rota + permissão (links só aparecem para quem abre o destino); estilos em `src/styles/admin-visao-geral.css` (apenas tokens do shell `.zip-admin`).
- `src/lib/visaoGeralContrato.ts` — contrato tipado de `GET /api/admin/visao-geral` (v2), compartilhado por tela e Worker.
- `worker/admin-visao-geral.ts` — somente carrega dados (leitura); falhas de leituras secundárias viram `avisos`, não zeros.
- `worker/visao-geral-agregacao.ts` — agregação pura e testada (`visao-geral-agregacao.test.ts`): fila de trabalho com severidade (crítica = prazo operacional vencido), finanças do mês, carteira, jornada V46 e agenda de 7 dias. Reaproveita `etapaCentral`/`prazoCirurgico` (`admin-agenda-central.ts`), `requiredPaid`, `getAppAccessRequirements` e `financeiro-calculos.ts` — não reimplementar essas regras aqui.
- Permissão: `visao_geral.ver` ou `relatorios.visualizar` (`worker/admin-route-permissions.ts`).

### Financeiro

Procurar:

- `src/features/financeiro/` e a rota `/admin/financeiro`;
- `worker/admin-financeiro.ts` — resumo, recebíveis, validações e baixa manual;
- `worker/admin-finance.ts`;
- `worker/admin-parcelas.ts`;
- `worker/client-boletos.ts`;
- `financeiro_recebimentos` e `boletos`;
- providers bancários;
- Conta Azul/Mercado Pago.

Toda baixa precisa de identidade da parcela, origem, idempotência e auditoria.
As rotas antigas `/admin/pagamentos` e `/admin/parcelas` são apenas redirects para abas do Financeiro Unificado.

### Agenda e termos

Procurar:

- página de agenda admin (`/admin/agenda`): `src/features/scheduling/CentralAcompanhamento.tsx` com três abas — **Jornada das clientes** (`JornadaBoard.tsx`, quadro com as 5 etapas lado a lado, estilo funil de CRM, com filtro por quem precisa agir; cada lista separa "Ação da equipe" (cartões com a próxima ação) de "Aguardando" (linhas compactas da cliente/sistema)), **Agenda de termos** (`TermsAgendaTab.tsx`) e **Agenda cirúrgica** (`SurgeryAgendaTab.tsx`); calendário e painel do dia em `AgendaCalendar.tsx`; estilos em `agenda.css` (tokens do shell; o `.v46` interno segue servindo modais e drawer). Parâmetros de endereço: `?etapa=<preEligibility|financialReview|termsConfirmed|financialRelease|surgeryConfirmed>` (destaca a coluna), `?aba=termos|cirurgia` e `&data=AAAA-MM-DD`;
- `src/features/scheduling/jornada.ts` — somente exibição (testado em `jornada.test.ts`): o que é cada uma das 5 etapas e seus passos internos, como a cliente sai dela, filtros por etapa, a situação de cada cliente com **quem age agora** (Equipe, Cliente ou Automático), a ação principal da equipe e os bloqueios por falta de datas. A etapa em si vem pronta do Worker (`etapaCentral`); não decidir regra aqui. Fluxo real e funções do banco: `docs/FLOWS.md` §7.1;
- `src/features/scheduling/ProcessoTab.tsx` (+ `processo.css`) — aba Processo do drawer da cliente: trilha das 5 etapas e um único cartão "Agora" com a situação (mesma `situacao` de `jornada.ts` usada no quadro), quem age e só os dados/controles da sub-etapa atual (lista rótulo → valor → ação); histórico e documentos recolhidos. A ação principal fica no rodapé do drawer (`ClienteDrawer.tsx`, `botoesProcesso`);
- `src/features/scheduling/AtendimentoModals.tsx` — fluxos guiados: "Preparar atendimento" (responsável + previsão cirúrgica antes do dia) e "Registrar atendimento" (previsão → comparecimento → quitação), executando as RPCs em ordem e mostrando onde parou;
- calendário cliente;
- `worker/client-agenda.ts`;
- `worker/agendamento-acoes.ts`;
- RPCs/constraints de vagas;
- `worker/journey.ts`.

Usar a regra atual de `BUSINESS-RULES.md` §12: liberação em até 5 dias úteis após termos + quitação, e datas escolhíveis pela cliente só a partir da data dos termos + 90 dias (migration_076).

### Jornada/liberação

Procurar:

- `worker/journey.ts`;
- componentes de progresso/solicitação;
- revisão financeira admin;
- solicitações de liberação;
- agenda de termos;
- quitação;
- liberação da cirurgia.

Uma única regra deve definir a transição de cada etapa.

### Notificações

Procurar:

- páginas/componentes administrativos de notificações;
- `worker/admin-notificacoes.ts`;
- código de push;
- templates/configurações;
- logs;
- baseline PWA de automação.

### App Android (Google Play)

- `android/` — projeto Trusted Web Activity que abre o app da cliente em tela cheia (ver `android/README.md`);
- `worker/android-asset-links.ts` + rota em `server/vercel-handler.ts`/`vercel.json` — `/.well-known/assetlinks.json`;
- `public/simulador-iphone.webmanifest` — manifesto do PWA (espelhado em `android/app/src/main/res/raw/web_app_manifest.json`);
- `.github/workflows/android-play-store.yml` — geração do `.aab`;
- guia de publicação: `docs/PLAY-STORE.md`.

### Configurações/design

Procurar:

- `src/features/admin/AdminSettingsPanel.tsx`;
- `src/features/admin/adminAppearance.ts`;
- ThemeProvider/ThemeToggle (painel);
- app da cliente — modo escuro premium: `src/lib/temaCliente.ts` (claro/escuro/automático,
  `html[data-tema-cliente]`), controles em `src/components/cliente/tema/ControlesTema.tsx`
  (menu Mais e Configurações → Aparência), paleta gerada por `scripts/tema-escuro-cliente.mjs`
  → `src/styles/client-dark.generated.css` (roda no `prebuild`; não editar à mão) e ajustes
  finos em `src/styles/client-dark.css`. Cor nova no app claro entra no escuro ao rodar
  `npm run tema:escuro`;
- tokens CSS;
- API/configurações no Worker;
- tabela `configuracoes`.

Não remover light/dark ou opções existentes durante refino.

### Integrações

Procurar:

- `worker/integrations-core.ts`;
- providers/adapters;
- webhooks;
- factory/configuração;
- env bindings.

UI nunca deve conhecer detalhes de autenticação do provedor.

### Colaboradores

Procurar:

- `src/features/staff/`;
- handlers `worker/staff-*`;
- tabelas de staff, comissão, treinamento;
- permissões.

### Clube de Vantagens

Procurar:

- `credit-ops` apenas se realmente for o domínio ativo correspondente;
- tabelas de pontos/recompensas/referrals;
- APIs da cliente e admin.

Não assumir equivalência pelo nome; confirmar comportamento.

## 4. Estrutura alvo por domínio

A evolução deve caminhar incrementalmente para algo equivalente a:

```text
src/
  app/                 # composição/roteamento da SPA
  features/
    auth/
    client/
    contracts/
    installments/
    finance/
    scheduling/
    journey/
    notifications/
    staff/
    rewards/
    integrations-admin/
  components/
    ui/                # design system compartilhado
  services/            # HTTP/clientes transversais
  config/              # config pública/tokens
  lib/                 # utilidades técnicas
  types/

worker/
  index.ts              # composição/roteamento
  routes/
    client/
    admin/
    webhooks/
  domain/
    contracts/
    installments/
    finance/
    scheduling/
    journey/
    commissions/
    rewards/
  providers/
    rd-station/
    conta-azul/
    mercado-pago/
    banks/
  auth/
  validation/
  observability/
  shared/

supabase/
  migrations/
  seed/
  docs/
```

Isso é direção, não autorização para mover tudo de uma vez. Refactors estruturais devem ser incrementais e cobertos por testes.

## 5. Regra para IA localizar mudança

Ao receber um pedido como “mudar X”, seguir:

1. pesquisar o termo/feature no React;
2. localizar a rota/handler correspondente no Worker;
3. pesquisar coluna/RPC/migration relacionada;
4. consultar PWA se X existia lá;
5. consultar `BUSINESS-RULES.md`;
6. só então editar.

Se houver duas implementações concorrentes, primeiro determinar qual está realmente no runtime ativo.

## 6. Sinais de dívida que exigem cautela

- `src/app/` com legado Next;
- `next.config.js` e arquivos de Netlify ainda no repositório;
- `src/shims/`;
- `api/` usado para Preview Vercel;
- handlers grandes diretamente em `worker/`;
- regras duplicadas entre `client-agenda.ts` e `journey.ts`;
- migrations históricas com numeração duplicada;
- componentes grandes com fetch + regra + UI no mesmo arquivo.

Não corrigir todos simultaneamente. Marcar e reduzir dívida conforme o domínio for migrado.

## 7. Ao terminar uma mudança

Atualizar este mapa se:

- um domínio mudou de pasta;
- uma rota foi substituída;
- uma regra mudou de autoridade;
- um bloco legado foi removido;
- um provider novo foi adicionado.

Um codemap desatualizado é pior do que um codemap curto.
