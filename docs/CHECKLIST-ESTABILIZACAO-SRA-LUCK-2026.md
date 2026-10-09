# Checklist de estabilização e entrega — Sra. Luck

Atualizado em **09/10/2026**. Escopo: Sra. Luck React e Dev Console.

**Regra para fechamento:** marcar `[x]` somente quando o critério **completo da tarefa** estiver verificado por evidência objetiva no ambiente correto. PR aberto, build verde ou deploy `READY` isoladamente não bastam. Mudanças parciais ficam como `[ ]` com notas de andamento.

**Progresso: 1/22 (4,5%).**

## Infraestrutura — 1/5
- [x] **01 Identificar os projetos de produção corretos.** GitHub, Vercel e Supabase inventariados em `AUDITORIA-INFRA-2026-10-09.md`. Confirmadas as referências dos endpoints e variáveis não secretas. A divergência de segregação do banco Console é pendência técnica **independente**, não muda a identificação do inventário.
- [ ] **02 Confirmar deploy automático em preview E produção na nova Vercel.** **Andamento comprovado:** previews React PR #124 e Console PR #19 criados por Git (`source:git`, `READY`); teste externo GitHub Actions #125 passou 4/4 endpoints HTTP 200. **Regressão/pendência crítica 09/10:** merge do PR #126 na `main` SHA `8b73e4c1da6b1b252d61e8e49f268de5c89d4cd9` **não gerou deployment de produção** na equipe `juntoapp` (`prj_MRNwqE9pbedtwPOvGUUDN2wVJbFx`); última produção `READY` ainda apontava SHA anterior `cd3fdc3`. Tentativa manual de `target=production` para commit exato devolveu **HTTP 402 `api-deployments-free-per-day`** (>100 deploys). GitHub só reportou checks Vercel de contas antigas bloqueadas. **Reaberta até** resolver quota/conexão, publicar commit, confirmar SHA/alias de produção e retestar HTTP; preservar histórico anterior de previews.
- [ ] **03 Conciliar main, develop e PR #117.** GitHub confirmou que a `develop` ainda difere da `main` (53 commits adiante/10 atrás). O [PR #122](https://github.com/Guidoka7/sra-luck-react/pull/122) já reúne as duas linhas e o PR #117 (133 arquivos) e tem CI/segurança verde; os dois jobs de `pg_cron` exigidos para retirada dos crons Vercel foram verificados `active=true`, cada um com 2/2 execuções sucedidas nas últimas 72h. **Pendente**: homologação BI, revisão final, autorização de merge em `main`, integração e avanço seguro de `develop`. Não mesclar PR #117 diretamente na `main`.
- [ ] **04 Versionar alterações do Supabase.** Dry-run de reconciliação do Console avançou: 14 tabelas `dev_*` equivalentes em colunas/constraints/índices; **896 PKs** da base dedicada presentes na operacional (**1.080 PKs**, **184 só na operacional**, **9 linhas compartilhadas com campos operacionais diferentes**). A conta técnica tem os mesmos vínculos de identidade em ambas as bases, mas autenticação funcional não foi homologada. Relatório e plano no [PR #19 do Dev Console](https://github.com/Guidoka7/sra-luck-dev-console/pull/19). Não houve migração, backup testado nem revisão completa de versionamento: tarefa **aberta**. Divergência adicional observada: rotina `integracoes_disparar_continuacao_crm()` instalada em produção utiliza `sra_internal.scheduler_dispatch`, enquanto o SQL versionado na migration 126 descreve caminho diferente; requer inventário e reconciliação da origem da função antes de DDL.
- [ ] **05 Verificar backup e restauração.** As duas organizações Supabase estão no Free, sem backups automáticos gerenciados. Dois bancos (62 MB/12 MB aproximados), Storage operacional com **4 buckets privados, 61 objetos em dois deles, 5.491.373 bytes** de metadados. No [PR #19 do Dev Console](https://github.com/Guidoka7/sra-luck-dev-console/pull/19) há runbook, validador SHA-256 de dumps SQL, **verificador do inventário/bytes Storage**, casos de testes automatizados e consulta SQL somente leitura para aceitação da restauração. CI passou nos commits testados; **nenhum backup real foi gerado nem restaurado**, nem o conjunto de objetos baixado. Exigir backup cifrado externo, restauração completa em clone e testes funcionais antes do fechamento.

## Segurança — 0/4
- [ ] **06 Auditar autenticação de clientes e administradores.** Login da cliente por CPF + data de nascimento; há rate limit IP/CPF, porém falta segundo fator, sem alteração aprovada.
- [ ] **07 Verificar funcionamento real da biometria.** WebAuthn local não valida assinatura server-side. Mitigação proposta PR #124: retirar UI, ainda não publicada/homologada.
- [ ] **08 Revisar exposição de credenciais e permissões.** Não imprimir, copiar ou versionar segredos.
- [ ] **09 Validar políticas de acesso aos dados.** Conferir RLS, funções e privilégios no banco atual.

## Operação — 0/5
- [ ] **10 Conferir clientes e dados financeiros no banco atual.** Em 09/10, Supabase `sra-luck-production`: 6 clientes, 180 boletos, 5 agendamentos, 333 negociações RD, 654 contatos RD e 367 novas vendas. Contagem não constitui reconciliação de negócio.
- [ ] **11 Auditar importação completa dos funis do RD.** **Diagnóstico somente leitura de 09/10:** 15 funis catalogados, 9 funis selecionados para o pré-cadastro; 371 vendas importadas (87 foi uma execução manual, não limite), 401–405 registros no espelho de 8 funis; **337 vendas RD do pré-cadastro ausentes do espelho**. Estado `crm_contagens` parado desde 01/10 com `ESPELHO_MIGRADO_INCOMPLETO` e nenhuma varredura completa recente demonstrada. Cron SQL 307/307 sucessos em 72h, porém o scheduler registrava **1 despacho HTTP da continuação** desde 08/10, sem atualização do espelho; função de produção diverge da migration 126. **417 pendências abertas**: 371 campos ausentes, 21 status não ganho, 17 fora de funil e 8 possíveis duplicidades. Todos os 371 pré-cadastros estão sem CPF/valor/quantidade; os dois funis com mais vendas configuram CPF/valor como `ignorar`, exigindo validação de regras com o Comercial. 279 vendas sem vendedora têm owner RD, **não equivalem a vendedora**. Arquivo reproduzível `qa/rd/auditoria_cobertura_rd_read_only.sql` e [relatório](https://github.com/Guidoka7/sra-luck-react/blob/docs/auditoria-infra-2026-10-09/docs/AUDITORIA-RD-COBERTURA-2026-10-09.md). **Não concluída**: regularizar despacho/retomada com orçamento/backup, varredura completa 15 funis e homologar campos/duplicidades.
- [ ] **12 Verificar rotinas duplicadas.** **Correção isolada PR #126 MERGED** na `main` em 09/10 SHA `8b73e4c1` (remove duas entradas Vercel Cron de `vercel.json`, mantém API; teste Vitest e consulta SQL somente leitura, CI do PR verde). **NÃO IMPLANTADA em produção:** Vercel `juntoapp` não criou deploy para o SHA novo e tentativa manual falhou 402 por limite diário; último deployment de produção continua no commit anterior que contém os dois crons. `pg_cron` das rotinas financeiras/mensagem segue ativo, 2/2 execuções `succeeded` em 72h; resposta do dispatcher financeiro HTTP 200 em 09/10 11:05 UTC com 0 enviados, 2 ignorados e 0 falhas. Sem comprovação de duplicação entregue. **Pendente:** liberar deploy, validar Vercel Cron Jobs ausentes no release atual, `pg_cron` operando e ausência de duplicidade de notificações na produção.
- [ ] **13 Validar cálculo de juros, multa e feriados.** Exige validação Financeiro/Jurídico.
- [ ] **14 Homologar regras de liberação financeira.**

## Aplicativos — 0/4
- [ ] **15 Testar APK Android em aparelho real.**
- [ ] **16 Validar notificações e atualizações do aplicativo.**
- [ ] **17 Gerar build funcional para iOS.**
- [ ] **18 Preparar documentação exigida pelas lojas.**

## Entrega comercial — 0/4
- [ ] **19 Inventariar código e propriedade intelectual.**
- [ ] **20 Documentar infraestrutura e dependências.**
- [ ] **21 Definir escopo final da cessão.**
- [ ] **22 Homologar e assinar termo de aceite.**

## Bloqueios/observações fora da tarefa de identificação
- Equipe Vercel `juntoapp` no plano Hobby; uso comercial e limites de deploys exigem decisão de titular.
- Verificação HTTP externa **PASSOU 4/4** (PR #125, GitHub Actions run `37967384577`) em 09/10/2026. Evidência de disponibilidade de rotas públicas, não de sessão ou fluxos críticos. Não interpretar erro de resolução DNS do ambiente interno da auditoria como queda comprovada do serviço.
- Projetos legados em outras duas equipes Vercel seguem conectados ao mesmo repositório, gerando status de bloqueio. Mais o projeto Netlify `sraluck`, que produz falha real de build no PR #125. Inventário de IDs, riscos e desligamento por projeto em `docs/LIMPEZA-CI-LEGADO-2026-10-09.md`; as ações de desconexão ainda **não** foram realizadas.
- Dev Console na Vercel atual usa `DEV_SUPABASE_URL` e `DEV_SUPABASE_PROJECT_REF` apontando para o **banco Sra. Luck Production**, embora exista Supabase dedicado ao Console. Os dois têm `dev_*` com quantidades divergentes. Não trocar referências sem migração e rollback.
- A rede local da auditoria não conseguiu resolver DNS, mas o GitHub-hosted runner **comprovou HTTP 200 em 4/4 rotas públicas** no workflow `37967384577`. **Testes de login, sessão, RBAC e operações financeiras permanecem pendentes**; HTTP 200 não é homologação de negócio.
