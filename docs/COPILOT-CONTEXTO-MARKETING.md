# Memória estruturada — Sra. Luck | Marketing e VS Code Copilot

> **Registro de continuidade da conversa em 09/10/2026.** Documento para retomar o projeto entre sessões, não é transcrição literal do chat. Revisar alterações recentes do Git e do ambiente antes de assumir que um estado antigo continua verdadeiro. Não inserir segredos aqui.

## 1. Pedido e objetivo do usuário
O responsável está desenvolvendo o módulo **Marketing** do Admin Sra. Luck React, com visual executivo de alta qualidade, navegação fluida, animações cinematográficas e indicadores auditáveis. Pediu para o Copilot do VS Code "memorizar" esta conversa e **não obrigá-lo a recadastrar configurações de ambiente no dia seguinte**. O contexto deve permanecer legível dentro do repositório e ser recuperado após abrir uma nova sessão do chat.

**IMPORTANTE:** ChatGPT e VS Code Copilot são chats diferentes. Este arquivo faz o papel de contexto permanente do repositório; não importa automaticamente o histórico original para a interface de Chat do Copilot.

## 2. Onde trabalhar

- Repositório GitHub privado: `Guidoka7/sra-luck-react`.
- **Branch do trabalho de Marketing:** `feat/marketing-annual-forecast-ceo`.
- Pull Request de homologação: **#129**, aberto em rascunho, não mesclado na revisão de 09/10/2026: <https://github.com/Guidoka7/sra-luck-react/pull/129>.
- HEAD na última validação visual/de deploy antes de salvar este contexto: **`ca427e7f71197fdba097b8a0e4b3337fac74fb4d`**. Este SHA é somente um *marco histórico*, não fixar o trabalho nele. Os próprios arquivos deste contexto adicionam commits posteriores.
- Ambiente local no Windows: projeto utilizado no VS Code em `C:\Users\Administrador\sra-luck-react-1` (confirmar se é a pasta atualmente aberta). Porta Vite 5173.
- Sincronização local com o GitHub: `npm run dev:auto` (script `scripts/dev-sync.mjs`) a cada 10 segundos, limitado à branch autorizada; a tarefa `.vscode/tasks.json` pode rodar na abertura da pasta após autorização do VS Code.
- **Não modificar a `main` nem publicar a produção** sem autorização explícita. O projeto de produção e o DEV Console são ambientes distintos da branch de Preview.

## 3. O que já está implementado no Marketing

### Página 1 — Previsão anual
- Rota: `/admin/marketing` (também alias `/admin/marketing/previsao-anual`).
- Frontend: `src/features/marketing/MarketingExperience.tsx`, `marketing-experience.css` e componentes auxiliares.
- API autenticada: `/api/admin/marketing/anual?ano=AAAA`.
- Backend: `worker/marketing-annual.ts`, `worker/admin-reports.ts`.
- Grade de 12 meses, entradas previstas, recebimentos, vencimentos, elegibilidade de contratos e cartas cirúrgicas comprometidas/pagas, com gráficos contextuais, filtros e CSV.
- Indicador **Ativos × Cancelamentos** em formato compacto no ano e no mês; clicar abre painel animado com taxa, composição, linha do tempo mensal, eventos auditáveis e lista filtrável.
- Fontes: `worker/marketing-cancellation.ts`, `src/features/marketing/MarketingCancellations.tsx` e CSS correspondente.
- **Precisão:** taxa por *safra de cadastro com status contratual atual*. Fórmula: contratos cadastrados no período que estão cancelados hoje ÷ (cadastrados no período ativos hoje + cancelados hoje). Isso **não é a taxa de eventos de cancelamento ocorridos naquele mês**. Mostrar em separado as transições explicitamente auditadas para cancelado, quando houver. Não usar `updated_at` ou arquivamento como data efetiva de cancelamento.
- Taxa não inclui categorias fora de `ativo`/`cancelado`, como suspensos; o painel deve informar o universo.
- Os dados de carteira se referem aos clientes **cadastrados no aplicativo**, não necessariamente a todos os negócios do RD Station CRM.

### Página 2 — Mapeamento e Vendas (redesign territorial de 09/10/2026)
- Rota: **`/admin/marketing/mapeamento-vendas`**. A página anterior com três cards genéricos foi **substituída**, conforme solicitação explícita.
- Objetivo atual: **mapa cinza fiel dos 26 estados e do Distrito Federal**, como peça principal, com as siglas dos estados; calor pulsante localizado **perto da cidade cadastrada da cliente**, proporcional ao número de contratos classificados de cada cidade; **filtro Ambos / Online / Presencial**; gráfico de pizza interativo **ao lado** do mapa; link discreto **Relatório de clientes** num canto, lista de clientes fora da tela principal.
- Fonte da malha: arquivo `src/features/marketing/brazil-states.geojson` com 27 UFs, derivado de GeoJSON com metadados IBGE publicado sob CC0: `henriquemalvar/br-geojson` (ver documentação `docs/MARKETING-MAPA-VENDAS.md`).
- Código principal: `src/features/marketing/MarketingMappingSales.tsx`, `marketing-mapping-sales.css`, `marketing-sales-map-data.ts`, `marketing-sales-map-data.test.ts`. Navegação `MarketingSectionNav.tsx`. Animações via **Framer Motion (API Motion)** e CSS, com acessibilidade e suporte `prefers-reduced-motion`.
- API read-only autenticada por sessão administrativa e permissão `RELATORIOS_VISUALIZAR`: **`GET /api/admin/marketing/vendas-mapa`** em `worker/admin-reports.ts`. **Ainda retorna `status: "aguardando_integracao"` e nenhum ponto.**
- Contrato futuro de dados **agregados por município IBGE**: `municipioId`, `municipio`, `uf`, `latitude`, `longitude`, `online`, `presencial`. Lat/long representam centro do **município validado**, nunca coordenada exata de casa/cliente; incluir `semGeolocalizacao` e `semCanal` para cobertura.
- NÃO inventar estados quentes, coordenadas de clientes nem percentuais durante a ausência de dados. O mapa exibe geografia real interativa em cinza, e gráficos sem proporção; ondas de calor **só aparecem quando pontos validados chegarem do backend**.
- Estados são clicáveis com teclado e mouse, seleção expõe recorte geográfico. Botões e legenda aplicam filtro de modalidade; fatias são clicáveis quando dados estiverem disponíveis. O link Relatório de clientes abre um diálogo informando integração pendente com acesso ao cadastro operacional, sem listar registros inventados.
- Dados individuais, CPF, nome e endereço não entram no endpoint agregado. Em eventual relatório de clientes futuro, exigir autorização e minimização de dados.
- Pendência do usuário: definir a fonte oficial de venda (contrato no CRM ou no cadastro operacional), regra de classificação online/presencial, deduplicação dos contratos, definição de cancelamentos e mapeamento das cidades.
- **Não afirmar produção, homologação completa ou precisão de venda ainda.** O último deploy READY listado abaixo é anterior a esse redesign até que o novo Preview seja publicado e testado.

## 4. Último Preview Vercel efetivamente verificado

- Deploy de teste **READY**: `dpl_4R8211UZh4EPSYVfi9aoMEkp77xq`.
- URL imutável daquela publicação: <https://sra-luck-react-m843ha35x-juntoapp.vercel.app/admin/marketing/mapeamento-vendas>.
- URL da Previsão Anual no mesmo deploy: <https://sra-luck-react-m843ha35x-juntoapp.vercel.app/admin/marketing>.
- SHA publicado nesse deploy: `ca427e7f71197fdba097b8a0e4b3337fac74fb4d`.
- Checagens realizadas: ambas as rotas HTTP 200; `/api/health` HTTP 200 e `supabaseConfigured: true`. **Não há comprovação de teste autenticado de ponta a ponta nem de todos os dados privados.**
- A equipe do projeto Vercel do Preview era **Junto app**; pode ocorrer limitação temporária de deploys no plano Free. Não mudar plano nem cobrar sem instrução.
- Projeto Vercel vinculado anteriormente: `prj_MRNwqE9pbedtwPOvGUUDN2wVJbFx`. Verificar os IDs no painel antes de ações.
- **Nenhum merge em produção foi autorizado**, e PR #129 estava aberto como draft.

## 5. Resultado dos testes mais recentes

Em 09/10/2026, GitHub Actions no commit `ca427e7` aprovou:
- **808 testes unitários**, 92 arquivos de testes.
- Verificação TypeScript.
- Build Vite/Worker.

Esses resultados não substituem validação interativa, funcional e com autorização dos usuários no Preview; são um marco que deve ser conferido novamente após novos commits.

## 6. Configuração local que NÃO deve ser perdida

O usuário informou ter conseguido configurar o Preview local e o segredo `CLIENTE_SESSION_SECRET`.

| Arquivo privado local | O que contém | Versionamento |
|---|---|---|
| `.env.local` | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` públicas para o frontend | Ignorado pelo Git |
| `.dev.vars` | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CLIENTE_SESSION_SECRET`, `VERCEL_ENV`, `PUBLIC_APP_URL` do Worker | Ignorado pelo Git |

- **Esses dois arquivos permanecem na pasta do computador depois de fechar VS Code, desligar ou reiniciar o PC. Não é necessário recadastrá-los amanhã.**
- Não executar `Copy-Item` sobre arquivos existentes sem checar primeiro: isso sobrescreveria configurações do usuário.
- O próprio segredo de sessão foi gerado localmente via `node:crypto`; não armazenar seu valor aqui, nem em chat, nem no GitHub. Se o usuário perder o arquivo e precisar gerar outro segredo, sessões antigas serão invalidadas.
- O template seguro está em `.env.example` e `.dev.vars.example`. Nunca colocar `SERVICE_ROLE` em `VITE_*`.
- Acesso ao painel exige um administrador válido, com permissão `RELATORIOS_VISUALIZAR`.
- `supabaseConfigured: true` apenas confirma presença de variáveis; não comprova login real.
- O Supabase com que os arquivos locais apontam **não foi inspecionado diretamente neste registro**; confirmar o identificador da URL sem expor a chave privada antes de testar ações no banco.
- A organização Supabase `guidokasi7@gmail.com's Org` (`evhnwkjribeafcaxipnd`) tem plano Free e projetos `sra-luck-production` e `junto-app`. O usuário compartilhou egress de **0,39 GB de 5 GB**, excedente 0 GB. Isso **não confirmou excesso de cota**; erro anterior `exceed_egress_quota` poderia vir de outro projeto/período. Não pagar nem alterar banco com base em suposição.
- A outra organização conectada possui `sra-luck-dev-console` e um projeto chamado `gquavx@gmail.com's Project`; não presumir que seja o Supabase DEV correto sem confirmação.

### Retomar após reiniciar o computador

No VS Code, abrir a mesma pasta do projeto, preferencialmente usando a tarefa automática já configurada. Caso necessário, no PowerShell:

```powershell
cd C:\Users\Administrador\sra-luck-react-1
git branch --show-current
git status --short
Test-Path .env.local
Test-Path .dev.vars
$env:DEV_SYNC_BRANCH="feat/marketing-annual-forecast-ceo"
$env:DEV_SYNC_INTERVAL_MS="10000"
npm run dev:auto
```

Esperado: ambos `Test-Path` retornam `True`. **Nunca executar um comando para imprimir o conteúdo desses arquivos.** Se o Git indicar alterações locais, preservar as mudanças; o sincronizador pausa intencionalmente para não sobrescrevê-las.

URLs locais: <http://localhost:5173/admin/marketing> e <http://localhost:5173/admin/marketing/mapeamento-vendas>. Abrir navegador depois que Vite/Worker iniciar.

## 7. Próximos passos reais (não declarar completos antes da comprovação)

1. Confirmar que a branch atual está correta e sincronizar novos commits sem perder alterações locais.
2. Inspecionar localmente existência dos arquivos privados, iniciar Vite e verificar login admin com usuário de DEV autorizado **sem expor credenciais**.
3. Validar visualmente no navegador o submenu entre Previsão Anual e Mapeamento e Vendas, incluindo responsividade, histórico e sessões.
4. Definir quais métricas e filtros entram primeiro em Mapeamento e Vendas; cruzar definição de "lead", "venda", Fonte, Campanha, SDR e Vendedora com a fonte real RD Station CRM e banco operacional.
5. Confirmar chaves de CRM, política de consulta e autorização. Reaproveitar código existente, evitar duplicidades e reconciliar resultados; não consultar produção nem criar escrita no CRM sem autorização.
6. Implementar indicadores reais com APIs protegidas, filtros, gráficos e estados vazio/erro; testes de integridade e QA.
7. Atualizar este registro com decisões verificadas; somente fazer merge ou deploy de produção com ordem expressa.

## 8. Normas de trabalho do Copilot

- Ler `AGENTS.md`, regras operacionais e arquivos relevantes antes de editar.
- Distinguir **implementado no código**, **testado em CI**, **publicado em Preview** e **validado no ambiente correto**. Não chamar um passo de concluído sem evidência objetiva.
- Preservar as funções do Financeiro, agenda, app da cliente e segurança; mudanças de Marketing apenas no escopo aprovado.
- Não compartilhar ou registrar segredos nem copiar arquivos privados para README, commits, issues ou logs.
- Em caso de divergência entre dados do CRM e carteira Sra. Luck, reportar a divergência e não "corrigir" números por adivinhação.
- Anotar novas decisões e próximos passos neste arquivo, para não perder o fio do projeto entre sessões.

**Frase para retomar no Copilot:** "Leia `docs/COPILOT-CONTEXTO-MARKETING.md` e `AGENTS.md`. Quero continuar o Marketing exatamente de onde paramos, preservando as variáveis locais e sem tocar na produção. Verifique o estado atual antes de programar."


## Atualização de continuidade — modal por estado + filtro anual (09/10/2026)
- A página `/admin/marketing/mapeamento-vendas` evoluiu: clicar em qualquer UF abre overlay animado sobre o próprio mapa, com totais online/presencial, cidades com vendas priorizadas, busca por cidades e expansão das cidades sem vendas (ou ainda sem informação validada). Selecionar cidade mostra resumo, sem inventar ondas de calor.
- Catálogo agora tem 5.571 localidades oficiais incluindo Boa Esperança do Norte/MT (5101837); base local `src/features/marketing/brazil-municipalities.json`.
- Filtro de ano centralizado na parte superior; ano tem significado **ano do fechamento do contrato**, não data do cadastro da cliente. Rotas de API usam `?ano=`; backend read-only autenticado, ainda sem integração real do CRM. O relatório de clientes é buscado no endpoint dedicado, com listagem/CSV apenas quando os dados forem autorizados e validados.
- Código adicional: `src/features/marketing/MarketingStateModal.tsx`, `MarketingClientsReport.tsx`, `marketing-state-city-data.ts`, testes respectivos. Documentação e critérios em `docs/MARKETING-MAPA-VENDAS.md`.
- **NÃO afirmar que os registros de fechamento foram integrados**: ambos `vendas-mapa` e `vendas-relatorio` retornam `aguardando_integracao` até validação da fonte. Ondas reais, percentuais e cliente no relatório só aparecerão após essa fase.
- O status técnico do commit e o Preview devem ser consultados novamente na branch antes de dizer que estão prontos. Production nunca liberada por este pedido.


## Registro principal de continuidade entre chats — sexta-feira 09/10/2026
**LEITURA OBRIGATÓRIA PARA RETOMAR O EVOLUTIVO:** `docs/HANDOFF-MARKETING-EVOLUTIVO-2026-10-09.md`.

O usuário pretende retomar a partir de segunda-feira e pediu para preservar especialmente estas ideias: (1) manter mapa cinematográfico com modo foco, 27 UFs e 5.571 municípios; (2) exibir leads **e** contratos históricos/ativos/cancelados em camadas separadas; (3) obter UF e cidade no formulário de leads e confirmar no primeiro login, preferindo declaração voluntária a GPS/IP automático; (4) filtros de Fonte, Campanha, orgânico/pago e canal, por exemplo Instagram, aplicados ao mapa; (5) correlacionar investimento do Meta com leads, conversões e contratos por região para localizar gastos sem resultado e oportunidades de expansão; (6) preservar 162 clientes sintéticas somente em DEMO e isoladas do banco real. A integração de CRM/Meta e gastos regionais **ainda é proposta**, não funcionalidade concluída.

Não implementar o roadmap sem o usuário retomar e definir o próximo passo. Conferir primeiro o estado atual da branch/Preview. O handoff registra a visão de produto e o plano de prioridades, com separação explícita de dados reais, sintéticos e não disponíveis.
