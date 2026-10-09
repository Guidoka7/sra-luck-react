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

### Página 2 — Mapeamento e Vendas
- Rota independente: **`/admin/marketing/mapeamento-vendas`**.
- Frontend: `src/features/marketing/MarketingMappingSales.tsx` e `marketing-mapping-sales.css`.
- Navegação compartilhada: `src/features/marketing/MarketingSectionNav.tsx` e `marketing-section-nav.css`.
- Roteamento SPA: `src/main.tsx`.
- Estrutura visual criada em três pilares: **Mapeamento de origem** (Fonte, Campanha, canal), **Jornada comercial** (SDR, reuniões, etapas do funil), **Vendas e conversão** (vendedora, venda, conversão).
- **Ainda não está conectada aos indicadores reais do CRM.** A página exibe estrutura e fluxos ilustrativos, não totais ou taxas operacionais. Não tratar como analytics concluídos.
- Próxima definição do usuário: começar pelo **mapeamento de origem dos leads** ou pelo **funil de vendas e desempenho das vendedoras**; usuário ainda não respondeu nessa conversa.
- Contexto de regras desejadas: campos `Fonte` e `Campanha` devem ser capturados automaticamente quando possível (link, UTM, campanha, referrer), com tratamento de ausências/duplicidades; SDR responsável pelo agendamento, funis e vendedora que realizou a reunião precisam ser identificados conforme o CRM. As definições de negócio e as fontes de verdade **ainda exigem validação**, não inventar percentuais.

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
