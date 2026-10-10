# HANDOFF — Sra. Luck | estabilização, BI e continuidade

> Atualizado em 10/10/2026 (America/Sao_Paulo). Este arquivo permite retomar o trabalho em outro chat. Fonte de verdade para status das 22 tarefas: [CHECKLIST-ESTABILIZACAO-SRA-LUCK-2026.md](./CHECKLIST-ESTABILIZACAO-SRA-LUCK-2026.md), na branch `main`. Nunca inferir que CI aprovado = funcionalidade homologada.

## 1. Instrução imediata ao próximo assistente

Continuar **diretamente nos repositórios conectados**, sem alterar design, navegação, fluxo, senhas, integrações já configuradas ou regras de negócio. Investigar e corrigir o máximo de bugs comprovados, em mudanças pequenas com testes, branches/PRs e merge apenas após CI. Preservar CRM, Web Push, Supabase, Conta Azul e contratos. Atualizar checklist **apenas com evidência objetiva de aceite**, incluindo produção quando exigida. Se ação depender de autorização de custo, exclusão/alteração de dados, backup e restauração, mudanças de autenticação, RLS, aplicação de migration crítica ou homologação financeira, parar **naquele ponto** e pedir autorização; continuar outras frentes seguras. Não forçar merge do grande PR #122. Não misturar projeto Sra. Luck com Juntô.

## 2. Estado verificado do checklist

Em 10/10/2026: **2/22 integralmente concluídas (9,1%)**. 20 abertas. O cabeçalho e os checkboxes do checklist oficial prevalecem sobre trechos históricos anexados que ainda possam mencionar 1/22.

| Nº | Frente | Estado real |
|---|---|---|
| 01 | Identificar projetos corretos GitHub/Vercel/Supabase | **CONCLUÍDO**, referências inventariadas |
| 02 | Confirmar deploy automático preview + produção | **CONCLUÍDO**, React Vercel READY e smoke público 4/4 HTTP 200 após deploy, incluindo Console |
| 03 | Conciliar `main`, `develop`, PR #117/#122 | ABERTO; grande merge exige revisão/homologação BI |
| 04 | Versionar/reconciliar Supabase e Console | ABERTO; divergência de dados e funções instaladas/migrations |
| 05 | Backup completo **e restauração testada** | ABERTO; ferramentas versionadas, não houve backup/restore real validado |
| 06 | Autenticação cliente/admin | ABERTO; PR #147 corrigiu data civil, falta QA de acesso e segundo fator |
| 07 | Biometria real | ABERTO; WebAuthn client-side sem verificação server-side, PR #124 draft propõe mitigação visual **não autorizada para alterar design** |
| 08 | Credenciais/RBAC/logs | ABERTO; PR #151 de sanitização em produção, falta QA funcional |
| 09 | RLS e isolamento de dados | ABERTO; auditoria SQL favorável, faltam testes por papel/IDOR e Storage |
| 10 | Clientes e integridade financeira | ABERTO; auditoria, PR #153; conciliação externa e QA pendentes |
| 11 | Importação RD/15 funis e espelho | ABERTO; PR #127 SQL não aplicado, filtros comerciais 9 funis preservados |
| 12 | Cron duplicado e notificações | ABERTO; PR #126 publicado e Vercel crons removidos, falta verificar entrega sem duplicidade |
| 13 | Juros, multa, feriados | ABERTO; exige Financeiro/Jurídico |
| 14 | Liberação financeira/cirúrgica | ABERTO; prazos validados no código, QA completo pendente |
| 15 | Testar APK Android real | ABERTO; testes em aparelho |
| 16 | Push e atualizações in-app | ABERTO; PR #158 draft, confirmar entregas reais |
| 17 | Build funcional iOS | ABERTO |
| 18 | Documentos/publicação nas lojas | ABERTO |
| 19 | Código, dependências e propriedade intelectual | ABERTO |
| 20 | Documentação da infraestrutura/dependências | ABERTO, documentação já parcial |
| 21 | Escopo da cessão | ABERTO, depende de definições contratuais |
| 22 | Homologação e termo de aceite | ABERTO, depende dos testes anteriores |

## 3. Infraestrutura — não confundir projetos ou ambientes

- React principal GitHub: `Guidoka7/sra-luck-react`; Dev Console GitHub: `Guidoka7/sra-luck-dev-console`.
- Vercel React projeto `prj_MRNwqE9pbedtwPOvGUUDN2wVJbFx`, time `juntoapp` (`team_RWavVqdMISvOcRW0rtqRCFzm`). Produção/aliases verificados: `sra-luck-react-tan.vercel.app`, `sra-luck-react-juntoapp.vercel.app` (não voltar à conta antiga pausada). Dev Console Vercel `prj_QsrusRrmmUGL46OQE13PY9bgvELi`.
- Supabase operacional `xkoewdrblitvzxqpnvfk`; Supabase dedicado Console `grjjatjnbcxksvftoqiv`. Ambos têm dados e riscos de reconciliação. Não executar migração, reset de cursores, importação forçada, RLS permissivo, limpeza, ou DDL crítico sem backup/restore homologado.
- Em 10/10, PR #126 e correções subsequentes foram publicados. Deploy React `dpl_8VhJnVkTbwfEbx8qoZVT9kNnzs5J` foi READY no SHA `4ebaf9c`; mais recente confirmado `dpl_447hqTXKUkNANXXdTjThm6eEULRB` READY SHA `346b6ef`, smoke externo 4/4 HTTP 200. Ao retomar, verificar novamente **main versus SHA de deploy**: a `main` pode ter avançado desde o último deploy. HTTP 200 não comprova login, integração RD, baixa nem push.
- `vercel.json` do release deixou de incluir os 2 Vercel Cron redundantes; agendadores pg_cron diários seguem ativos. Evitar restaurar crons duplicados. Nunca imprimir segredos, chaves OAuth, tokens CRM, Vault, senhas ou dados de cliente.

## 4. Correções já integradas (não repetir sem comparar a main)

- React **#126**: removidos dois Vercel Cron jobs redundantes, publicado.
- React **#128**: tratamento de erros PostgREST em cursores de contatos/contagens, RPC de travas, liberação, limpeza e logs RD.
- React **#130**: tratamento de erro de cursor/importação e proteção de edições locais no CRM.
- React **#131/#136**: checklist e auditorias de estabilização versionados.
- React **#132**: rejeição de datas civis impossíveis no cálculo de liberação cirúrgica.
- React **#133**: auditoria SQL de RLS/permissões nos Supabase operacional e Console (sem alteração de políticas).
- React **#134**: auditoria financeira read-only dos boletos.
- React **#135**: trava de fila de webhook RD validada, logs de falha de liberação.
- React **#139**: um recebimento pendente/rejeitado não substitui recebimento validado.
- React **#140**: filtro financeiro usa data civil real e calendário America/Sao_Paulo.
- React **#141**: gráfico financeiro separa competência de vencimento do mês de recebimento.
- React **#142**: relatórios de caixa excluem recebimentos rejeitados/pendentes, mas preservam conferência dos mesmos.
- React **#144**: filtro mensal válido e dia operacional nos relatórios; versão reconciliada, #143 fechado por conflito.
- React **#147**: **validação estrita de data de nascimento no login já integrada**. NÃO criar segunda correção duplicada sem revisar código final.
- React **#151**: sanitização de logs e falha de auditoria detectável; em deploy READY.
- React **#153**: erro da RPC de percentual/elegibilidade não aparece falsamente como 0% ou bloqueio; em deploy READY.
- Console **#19**: runbooks, testadores SHA-256 de backup e inventário Storage, CI e merge; **não significa backup real feito**.

## 5. PRs pendentes e impedimentos

- [PR #127](https://github.com/Guidoka7/sra-luck-react/pull/127) **OPEN/DRAFT, SQL NÃO aplicado**: corrigir dispatcher `integracoes_disparar_continuacao_crm` do endpoint genérico `/api/cron/integracoes` (policy 2/dia) para `/api/cron/integracoes/crm` (policy 24/dia); usar `integracoes_crm_ha_trabalho()` para contagens/espelho não pararem após vendas. PR inclui scripts explicitamente **NÃO APLICAR**, preflight com hash do DDL auditado, exigência de política CRM pausada e intervalo >= 3600s, testes e rollback condicionado à pausa. **Não executar** antes de backup real + restauração isolada + ensaio de carga + aprovação.
- [PR #122](https://github.com/Guidoka7/sra-luck-react/pull/122) **OPEN**: merge grande develop->main (BI / PR #117). Exige revisão e autorização de integração, não mesclar por automatismo.
- [PR #124](https://github.com/Guidoka7/sra-luck-react/pull/124) **OPEN/DRAFT**: mitigação da biometria client-side sem WebAuthn server-side. Usuário determinou **não alterar design**; não aplicar mitigação que remove/transforma UI sem autorização.
- [PR #158](https://github.com/Guidoka7/sra-luck-react/pull/158) **OPEN/DRAFT**: diferenciar erro de banco de aviso inexistente no push e auditar entrega; verificar CI e SHA atuais antes de integrar.
- **Última edição antes desta troca de chat:** branch `fix/cliente-data-nascimento-real-20261010` criada a partir de `main`; criado apenas `worker/cliente-nascimento.ts`. **NÃO houve testes, PR, merge ou deploy dessa branch.** Como o PR #147 já corrigiu validação de nascimento no login, **comparar primeiro** e provavelmente não duplicar. A pergunta anterior 'Deu certo?' não deve ser respondida afirmativamente sobre essa branch.

## 6. Evidências e números — snapshots datados, não estado ao vivo

**CRM/RD, auditoria de 09/10:** 15 funis conhecidos no catálogo; 9 funis/etapas habilitados especificamente para PRÉ-CADASTRO comercial. 87 vendas eram só uma execução manual; 371 pré-cadastros existentes; espelho ~401–405 negociações em 8 funis; 337 IDs de vendas do pré-cadastro ausentes no espelho na comparação inicial; contagens com `ESPELHO_MIGRADO_INCOMPLETO` e `ultimaCompletaEm=null`. Existiam 417 pendências RD (371 campos, 21 status, 17 fora de funil, 8 possíveis duplicidades). Os funis mais volumosos configuravam CPF e valor do contrato como `ignorar`: não inventar mapeamentos; `rd_owner_id` não é necessariamente vendedora. Ver `docs/AUDITORIA-RD-COBERTURA-2026-10-09.md` e `qa/rd/auditoria_cobertura_rd_read_only.sql`. Funções agendadas terem status SQL `succeeded` não prova despacho HTTP nem espelho completo.

**Financeiro, consulta 09–10/10:** 180 boletos, 156 não pagos e 24 pagos; sem valores negativos, fração abaixo de centavos, duplicidade das chaves verificadas ou parcelas órfãs. Embora `boletos.valor_recebido` esteja vazio nos 24 pagos, há **24 registros em `financeiro_recebimentos` validados**, somando R$ 54.999,96, correspondência interna 1:1 com os 24 boletos pagos; 10 rejeitados somando R$ 20.833,30. Não confundir ausência de dado no boleto com ausência de registro de recebimento; **não** contabilizar rejeitados como receita, nem presumir conciliação com extrato/Conta Azul. Não atualizar/estornar/pagar registros sem conferência.

**Segurança:** auditoria read-only em ambos Supabase: RLS habilitado nas tabelas públicas, sem tabelas públicas acessíveis sem RLS; funções `SECURITY DEFINER` inspecionadas sem execute para roles anon/authenticated; 4 buckets Storage privados na produção. Recomendações Auth incluem proteção contra senhas vazadas não habilitada; exige planejamento compatível com login existente. Isso não substitui QA IDOR, usuários de papéis distintos, secrets, URLs assinadas e autenticação.

**Notificações/cron:** pg_cron financeiro e mensagem do dia ativos, 3/3 execuções SQL sucedidas em 96h conforme auditoria; 4/4 smoke HTTP após deploy. Existem agrupamentos de lembrete sem chave de deduplicação; notificações `enviada` pelo provedor não comprovam entrega no celular. Item #12/#16 permanecem abertos até observação funcional.

## 7. Marketing, Power BI e outros trabalhos correlatos

- Marketing Evolutivo no React: mapa de calor por cidade/região relacionando leads, vendas, cancelamentos, contratos ativos e investimento do Meta Ads; integrar RD CRM (Fonte, SDR, reuniões realizadas/não) e formulários com cidade/estado; nunca povoar dados reais indiscriminadamente com clientes fictícias. Documento anterior: `docs/HANDOFF-MARKETING-EVOLUTIVO-2026-10-09.md` se disponível no repositório.
- Previsão Anual: calendário premium com acabamento inspirado no iPhone, espaçamento entre dias e indicadores A receber/Liberações; preservar funções e último design aprovado. Não transformar esta checklist de estabilização em redesenho visual.
- Power BI: mandato de 30 dias iniciado em 01/10/2026 para estudar, auditar, documentar e assumir relatórios do Felipe. Questões verificadas: data de reunião sem fallback, 61->20 reuniões em setembro/2026 por perda de 41 registros; 919 casos afetados globalmente; origem/Fonte, SDR, vendedora, leads órfãos e duplicidades; integração com RD, Conta Azul e eventual BigQuery. Não aplicar alterações de indicadores sem comparar dados de origem.
- Dev Console: preservar credenciais/integrações já funcionais (CRM, push, etc.); configurar somente funções autorizadas; pedido de monitoramento funcional avançado, diagnóstico e correções, sem sobrescrever configurações.
- **Juntô** é outro repositório (`Guidoka7/junto-app`) e produto de casal, com histórico pessoal versus conjunto, IA, notificações e atualizações in-app. Não misturá-lo com Sra. Luck. Também há landing executiva em `Guidoka7/sra-luck-experiencia-executiva`.

## 8. Ordem recomendada para retomar

1. Buscar checklist atual e SHAs de `main` + deployment real, incluindo produção React e Console; verificar CI, PRs abertos e logs sem expor segredos.
2. Continuar correções isoladas sem alterar UI/fluxo, sempre com testes automatizados e PRs pequenos. Se PR #147 já cobre nascimento, **não repetir a branch provisória**.
3. Para #12/#16, cruzar logs agregados de envio/notificação por IDs internos e deduplicação; testar Android com cliente QA, sem duplicar mensagem real.
4. Para #10/#13/#14, checar consistência dos cálculos, percentuais, feriados e relatórios; só marcar concluído após QA Financeiro/Jurídico e dados de teste.
5. Para #11, esperar backup restaurável e piloto de carga antes de aplicar o SQL draft #127; reconciliação do espelho não deve expandir filtros do pré-cadastro.
6. Para #03/#04, rever merge `develop` e divergência dos bancos com plano de reversão. Para #15–#18 e #19–#22, solicitar autorização/certificados/aceites na etapa específica; não fingir que build ou assinatura ocorreu.
7. Atualizar checklist **apenas quando o requisito da tarefa foi demonstrado no ambiente correspondente**. Se faltar credencial, backup, restauração, custo ou aprovação, registrar bloqueio e passar à próxima tarefa segura.

## 9. Prompt curto para iniciar novo chat

**'Continue a estabilização da Sra. Luck exatamente de onde paramos. Leia `Guidoka7/sra-luck-react/docs/HANDOFF-CONTINUIDADE-ESTABILIZACAO-2026-10-10.md` e `docs/CHECKLIST-ESTABILIZACAO-SRA-LUCK-2026.md` na `main`. A lista tem 22 tarefas e, na verificação de 10/10, apenas 01 e 02 estavam concluídas. Trabalhe diretamente no React e Dev Console, preserve design, fluxos, credenciais e integrações existentes; corrija bugs com testes e evidências, sem marcar concluído sem homologação. PR #127 SQL está draft e requer backup+autorização. Atenção: PR #147 já corrigiu nascimento; a branch provisória `fix/cliente-data-nascimento-real-20261010` NÃO estava pronta. Confirme os SHAs e siga em frente.'**

---

Documento de transição, não termo de aceite e não backup de banco. Se houver informação conflitante, consultar dados atuais das ferramentas e o checklist oficial; nunca tratar snapshot histórico como realidade instantânea.