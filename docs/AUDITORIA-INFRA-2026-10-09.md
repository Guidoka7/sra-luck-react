# Auditoria de infraestrutura — 09/10/2026

> Documento de constatação. Nenhuma mudança de produção é autorizada por este registro.

## Fontes verificadas
- Repositório GitHub `Guidoka7/sra-luck-react`.
- Equipe Vercel `juntoapp`, projetos `sra-luck-react` e `sra-luck-dev-console`.
- Metadados de deploys de produção, aliases e domínios da Vercel.

## Inventário verificado
| Serviço | Projeto | ID Vercel | Commit do último deploy de produção READY observado | Domínio de projeto verificado |
| --- | --- | --- | --- | --- |
| React | sra-luck-react | prj_MRNwqE9pbedtwPOvGUUDN2wVJbFx | cd3fdc303cf9d4010d61dd5678263003a47abde8 | sra-luck-react-tan.vercel.app |
| Dev Console | sra-luck-dev-console | prj_QsrusRrmmUGL46OQE13PY9bgvELi | 43f8969fffae317af6301b3fc32faeb8dc528cf3 | sra-luck-dev-console-eight.vercel.app |

Ambos os deploys consultados tinham estado `READY` e alvo `production`. Isso **não** comprova autenticação, integrações, banco, saúde de endpoints nem automação de publicação. O histórico recente do React contém tentativas de deploy **CANCELED** com alvo nulo (preview); não concluir daí indisponibilidade da produção.

## Divergência de branches
Comparação `main...develop` do GitHub em 09/10: `develop` está 53 commits à frente e 10 atrás da `main` (`status: diverged`). Não fazer merge direto; reconciliar diferenças com testes em branch isolada.

## Documentação a reconciliar, sem alterar regra de negócio
O README atual descreve backend `Cloudflare Workers` como arquitetura alvo e `Vercel Preview` para interface, enquanto os projetos de produção identificados estão na Vercel. Determinar por código/rotas quais responsabilidades estão efetivamente na Vercel e se há Cloudflare ativo antes de reescrever arquitetura.

O README da `main` apresentava a liberação cirúrgica como `até 90 dias corridos`, confundindo prazo de liberação da agenda com intervalo mínimo para a data cirúrgica. A branch deste PR já propõe correção textual alinhada ao `docs/BUSINESS-RULES.md`: 5 dias úteis para liberação (com condições documentadas) e 90 dias corridos para a data elegível. **Somente documentação; ainda sem merge nem homologação da regra em execução.**

## Próximos testes exigidos
1. Verificar HTTP dos domínios de produção, sem acessar dados de clientes.
2. Confirmar Git conectado, branch de produção e deploy gerado por push, sem publicação de alterações funcionais.
3. Validar banco Supabase correto e fontes de dados; não usar os números do projeto antigo como produção.
4. Reconciliar documentação com código e regra formalmente aprovada.
5. Documentar rollout e rollback antes de mesclar branches.


## Verificação complementar — mesma data
- A API Vercel `get_git_deployment_context` confirma vínculo GitHub dos projetos `sra-luck-react` → `Guidoka7/sra-luck-react` e `sra-luck-dev-console` → `Guidoka7/sra-luck-dev-console`.
- A equipe `juntoapp` consta no plano `hobby`. Avaliar adequação contratual antes de uso comercial continuado; nenhuma alteração de plano foi realizada.
- Tentativas de acesso HTTP a `sra-luck-react-tan.vercel.app`, `sra-luck-dev-console-eight.vercel.app` e ao domínio histórico `sraluckapp.vercel.app` não produziram resposta de aplicação verificável nos ambientes disponíveis para auditoria. **Não** interpretar essa limitação como indisponibilidade dos sites.
- Os deploys `READY` consultados têm metadados GitHub, mas origem `redeploy`. A existência do vínculo não demonstra que um novo `push` provoque publicação automaticamente; este teste permanece aberto.
- Recomenda-se ensaio de publicação isolado em preview sem alterar `main`, seguido por teste explícito de pipeline com autorização e mecanismo de rollback, antes de concluir a tarefa.

## Diagnóstico dos previews e do Git — 09/10/2026
- Branch isolada de teste: `test/vercel-preview-20261009`. Commits documentais `09f0e42` e `83854be` enviados sem alterações na `main`. Nenhum deployment desses SHAs foi localizado no projeto novo `prj_MRNwqE9pbedtwPOvGUUDN2wVJbFx` nas consultas realizadas.
- Logs de um deploy anterior cancelado (`dpl_DUTQfXXg7rZeG8Xcu9mB5dmx44H7`) comprovam: `if [ "$VERCEL_GIT_COMMIT_REF" = main ]; then exit 1; else exit 0; fi` e a mensagem `Ignored Build Step command returned exit code 0`. Portanto, previews daquele período foram **deliberadamente ignorados**, não falharam em compilação.
- Em 09/10 a configuração `commandForIgnoringBuildStep` do projeto **novo** foi redefinida para `Automatic`; evento Vercel confirma o salvamento. Não há prova de novo deploy automático após essa mudança.
- O GitHub atribuiu ao commit `83854be` dois status de falha (`Vercel – sraluckapp` e `Vercel – sra-luck-react`), ambos com URL da Vercel para `account deployment blocked`. O contexto `Vercel – sra-luck-react` é **ambíguo**, porque há projetos com esse nome em mais de uma equipe. Um deploy `READY` na equipe nova aparece como sucesso nesse mesmo contexto no commit `cd3fdc3`; não concluir que a equipe nova está bloqueada apenas pelo nome do status.
- Três equipes Vercel ainda têm projetos vinculados ao repositório `Guidoka7/sra-luck-react`: `guidoka7` (legada), `guidoka7-s-projects` (legada) e `juntoapp` (atual). A equipe nova hospeda os projetos de produção identificados acima. **Não** apagar ou alterar projetos legados antes de auditar dados, acessos, histórico e dependências.
- Uma tentativa explícita de deploy `preview` do commit de teste, pelo projeto correto na equipe `juntoapp`, retornou **HTTP 402 `payment_required`** da Vercel, com código `api-deployments-free-per-day` (limite diário superior a 100 deploys), `retryAfter=86400`. Nenhum deploy foi criado por essa tentativa. A ferramenta de linha de comando Vercel não estava instalada no ambiente de execução.
- O teste HTTP de domínios pelo ambiente da auditoria falhou por indisponibilidade de resolução DNS (`Could not resolve host`), e não constitui evidência de indisponibilidade dos aplicativos.

### Ações ainda necessárias
1. Identificar e retirar, pelo procedimento autorizado de gestão de integrações, os vínculos GitHub dos **projetos legados bloqueados** que comprovadamente não são mais utilizados. Não excluir projetos nem dados como atalho.
2. Resolver o limite/plano da equipe nova e validar política de utilização comercial, com ação do responsável pela conta.
3. Após liberados os deploys, criar novo commit isolado e observar **automaticamente**: GitHub push → projeto correto da Vercel → preview `READY` → teste HTTP da URL. Teste manual via API não satisfaz sozinho o critério de automatização.
4. Conferir que apenas o projeto de produção correto divulga status final no commit e que `main` continua apontando ao último release homologado.
5. Conservar rastreabilidade no PR; nenhuma tarefa ampla deve ser encerrada até o critério integral de aceite.

## Triagem adicional — autenticação biométrica da cliente
- Em `src/pages/client/MaisTab.tsx` (branch `main`), `ativarBiometria()` (aprox. linhas 109–146) usa **WebAuthn real para criar** uma credencial local: `navigator.credentials.create` com `userVerification: "required"`.
- A ID da credencial e um sinalizador são armazenados no `localStorage` (linhas 133–138); desativar remove apenas essas chaves (aprox. linhas 148–155).
- A pesquisa de código na `main` não encontrou chamada `navigator.credentials.get` ou fluxo de verificação de desafio/assinatura no servidor vinculado a essa funcionalidade.
- **Conclusão delimitada:** não é um botão fictício no sentido de não acionar WebAuthn; porém, o registro local, por si só, **não acrescenta controle de autenticação** às rotas nem demonstra proteção de sessão. A promessa textual de camada extra de proteção está desalinhada à implementação observada.
- **Tratamento recomendado:** implementar cadastro e autenticação WebAuthn de ponta a ponta (desafio gerado e validado no servidor, vinculação ao usuário e exigência de validação ao abrir acesso protegido), ou ocultar/desabilitar a opção com comunicação honesta até sua conclusão. A escolha exige decisão de produto. **Nenhuma alteração funcional foi feita nesta auditoria.**

## Inventário cruzado Vercel–Supabase (09/10/2026)
**Tarefa de identificação dos projetos de produção:** concluída quanto ao mapeamento de identidade, IDs e vínculos configurados. Não significa que a configuração de cada serviço esteja correta ou que o aplicativo esteja homologado.

- Vercel equipe atual `juntoapp` (ID `team_RWavVqdMISvOcRW0rtqRCFzm`):
  - React `sra-luck-react`: `prj_MRNwqE9pbedtwPOvGUUDN2wVJbFx`, domínio verificado `sra-luck-react-tan.vercel.app`, deploy de produção `cd3fdc3` com estado `READY`.
  - Dev Console `sra-luck-dev-console`: `prj_QsrusRrmmUGL46OQE13PY9bgvELi`, domínio verificado `sra-luck-dev-console-eight.vercel.app`, deploy de produção `43f8969` com estado `READY`.
- Supabase operação `sra-luck-production` (ref `xkoewdrblitvzxqpnvfk`, `sa-east-1`, `ACTIVE_HEALTHY`): variáveis **plain** `SUPABASE_URL` e `VITE_SUPABASE_URL` do projeto React apontam para essa referência. Contagem SQL exata na data: `clientes=6`, `boletos=180`, `agendamentos=5`, `crm_rd_negociacoes=333`, `crm_rd_contatos=654`, `novas_vendas=367`. Entidades do espelho CRM **não** são clientes finais.
- Supabase exclusivo histórico do Dev Console `sra-luck-dev-console` (ref `grjjatjnbcxksvftoqiv`, `sa-east-1`, `ACTIVE_HEALTHY`): existe, mas **a Vercel atual do Console não aponta para ele em `DEV_SUPABASE_URL`**. Tanto `DEV_SUPABASE_URL` e `DEV_SUPABASE_PROJECT_REF` quanto `SRA_SUPABASE_PROJECT_REF` apontam para a referência `xkoewdrblitvzxqpnvfk`.
- Dados técnicos `dev_*` presentes nos **dois** bancos, comparados por `count(*)`:
  - Banco exclusivo Console: `dev_users=1`, `dev_incidents=47`, `dev_metric_snapshots=414`.
  - Banco operacional Sra. Luck: `dev_users=1`, `dev_incidents=52`, `dev_metric_snapshots=506`.
- `README.md` e `ARCHITECTURE.md` do Dev Console declaram que sua autenticação e observabilidade usam um Supabase **exclusivo**. A configuração atual não corresponde ao desenho documentado. **Não alterar URLs, chaves ou mover dados até avaliar usuários, sessões, permissões, conflitos de PKs, cron e plano de retorno.**
- Testes HTTP *locais* do ambiente de auditoria não conseguiram resolver DNS. Porém, um **teste externo independente via GitHub Actions** confirmou HTTP 200 e tipos de conteúdo esperados em **4/4 rotas públicas** de produção em 09/10/2026 (`PR #125`, workflow `Sra Luck Public HTTP Health`, run `37967384577`). Esse resultado comprova disponibilidade dos endpoints públicos a partir do runner, **não** login, autorização ou fluxos críticos. Os deploys Preview (PR #124 React e PR #19 Dev Console) também foram verificados na equipe `juntoapp` como `source:git`, `READY`.

### Próxima correção segura (somente após plano e homologação)
1. Determinar a fonte de verdade das tabelas `dev_*` (valores atuais divergentes nos dois bancos).
2. Validar conexão, credenciais e isolamento de cada ambiente sem copiar segredos para relatórios.
3. Definir plano transacional de migração/rollback e testes de login do Console com usuários de QA.
4. Executar em preview isolado, com backup verificável, antes de mudar produção.
5. Verificar inexistência de regressão no React, Console, agendadores e alertas.

## Verificação de histórico de migrations (09/10/2026)
- Supabase exclusivo do Dev Console (`grjjatjnbcxksvftoqiv`): **5 migrations** registradas, incluindo `001_dev_console_base`, `002_infrastructure_observability`, `003_custom_apis`, `dev_connector_secrets` e `bi_console_oauth`.
- Supabase Sra. Luck Production (`xkoewdrblitvzxqpnvfk`): **147 migrations** registradas, com versões recentes ligadas a CRM, jornadas e Android.
- Essa contagem descreve o histórico de migrations e **não** demonstra equivalência de schemas, tabelas, conteúdo, funções ou políticas RLS. Os dois bancos possuem tabelas `dev_*` e divergência de quantidades. Não trocar `DEV_SUPABASE_URL` sem diff estrutural e plano de migração/backout, especialmente para autenticação e observabilidade.

## Estado do checklist
**1/22 concluído e 21/22 abertos (atualização de 09/10):** a identificação dos projetos permanece comprovada. A tarefa de deploy, antes considerada resolvida pelas evidências dos previews e do HTTP público, foi **reaberta**: o commit integrado à `main` via PR #126 **não produziu deploy de produção**. Não se presume entrega em produção com merge nem `READY` de outro SHA.


## Correção operacional integrada à main, ainda NÃO implantada — 09/10/2026

- [PR #126](https://github.com/Guidoka7/sra-luck-react/pull/126) foi incorporado à `main`, merge commit **`8b73e4c1da6b1b252d61e8e49f268de5c89d4cd9`**. O `vercel.json` atualizado na `main` **não contém** o array `crons`; permanece o roteamento `/api/(.*)` para `/api/index`. Foram acrescentados teste Vitest e auditoria SQL somente leitura. Os checks do PR passaram.
- **Vercel produção NÃO atualizou**: no projeto correto `prj_MRNwqE9pbedtwPOvGUUDN2wVJbFx`, time `juntoapp`, o último deploy com alvo `production` e `READY` observado continua `dpl_3VY3ZSBkFgnWH7Np9yTzZ9UxnQLZ`, commit antigo **`cd3fdc303cf9d4010d61dd5678263003a47abde8`**. Não foi localizado deployment para o SHA do merge.
- Ao tentar explicitamente criar um deploy de produção com `gitSource` SHA exato `8b73e4c1` no projeto/time correto, a Vercel retornou **HTTP 402 `payment_required`**, `api-deployments-free-per-day` (>100 deploys diários, `retryAfter=86400`). Nenhum deploy foi criado nessa tentativa. Não tentar contornar com novo projeto, equipe, billing não autorizado, promoção de SHA diferente nem exclusão de deploys.
- O GitHub atribui ao novo commit checks antigos `Vercel – sraluckapp` e `Vercel – sra-luck-react` com falha de conta bloqueada; não houve confirmação de check publicado pela equipe atual. Isso exige diagnóstico separado da integração automática, além da quota.
- As rotinas `mensagem-do-dia-diaria` e `notificacoes-financeiras-diaria` permanecem ativas no `pg_cron` da base atual `xkoewdrblitvzxqpnvfk`; cada uma teve 2/2 execuções `succeeded` nas últimas 72 horas. O registro efêmero de `pg_net` de 09/10 11:05 UTC confirmou HTTP 200 para a rotina financeira, com 0 avisos produzidos e 2 ignorados por janela.
- **Critério de fechamento pendente:** resolver quota de Vercel (titular da conta), emitir deploy do SHA corrigido em produção, verificar alias atual e jobs Cron ausentes na Vercel, conferir jobs `pg_cron` e sucesso das rotinas por HTTP/sem notificações duplicadas, e investigar por que o push de `main` não gerou deploy automaticamente.
- O PR #122 contém a mesma remoção de `crons` no contexto de uma reconciliação de 133 arquivos; revisar seu diff com a `main` atual e impedir reintrodução de configuração desatualizada. Sem merge automático daquele PR.
