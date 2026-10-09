# Checklist de estabilização e entrega — Sra. Luck

Atualizado em **09/10/2026**. Escopo: Sra. Luck React e Dev Console.

**Regra para fechamento:** marcar `[x]` somente quando o critério **completo da tarefa** estiver verificado por evidência objetiva no ambiente correto. PR aberto, build verde ou deploy `READY` isoladamente não bastam. Mudanças parciais ficam como `[ ]` com notas de andamento.

**Progresso: 1/22 (4,5%).**

## Infraestrutura — 1/5
- [x] **01 Identificar os projetos de produção corretos.** GitHub, Vercel e Supabase inventariados em `AUDITORIA-INFRA-2026-10-09.md`. Confirmadas as referências dos endpoints e variáveis não secretas. A divergência de segregação do banco Console é pendência técnica **independente**, não muda a identificação do inventário.
- [ ] **02 Confirmar deploy automático na Vercel nova.** React: PR #124, commit `d1b37d9`, deployment `dpl_473p7ZhM8poJj2AyDsftV4HsUrGL`, origem `git`, `READY`, CI verde. Dev Console: PR #19, commit `8153773`, deployment `dpl_8YetrxydtvYMJEt1eYcE8w4YmZBJ`, origem `git`, `READY`, workflows de validação e segurança verdes. **Ainda não concluído:** testes HTTP/funcionais de ambas as URLs não puderam ser comprovados pelo ambiente de auditoria; o GitHub também continua recebendo status de conta Vercel antiga bloqueada.
- [ ] **03 Conciliar main, develop e PR #117.** GitHub confirmou 53 commits exclusivos do develop e 10 da main. Sem merge.
- [ ] **04 Versionar alterações do Supabase.** Dry-run de reconciliação do Console avançou: 14 tabelas `dev_*` equivalentes em colunas/constraints/índices; **896 PKs** da base dedicada presentes na operacional (**1.080 PKs**, **184 só na operacional**, **9 linhas compartilhadas com campos operacionais diferentes**). A conta técnica tem os mesmos vínculos de identidade em ambas as bases, mas autenticação funcional não foi homologada. Relatório e plano no [PR #19 do Dev Console](https://github.com/Guidoka7/sra-luck-dev-console/pull/19). Não houve migração, backup testado nem revisão completa de versionamento: tarefa **aberta**.
- [ ] **05 Verificar backup e restauração.** As duas organizações Supabase estão no Free, sem backups automáticos gerenciados. Dois bancos (62 MB/12 MB aproximados), Storage operacional com **4 buckets privados, 61 objetos em dois deles, 5.491.373 bytes** de metadados. No [PR #19 do Dev Console](https://github.com/Guidoka7/sra-luck-dev-console/pull/19) há runbook, validador SHA-256 de dumps SQL, **verificador do inventário/bytes Storage**, casos de testes automatizados e consulta SQL somente leitura para aceitação da restauração. CI passou nos commits testados; **nenhum backup real foi gerado nem restaurado**, nem o conjunto de objetos baixado. Exigir backup cifrado externo, restauração completa em clone e testes funcionais antes do fechamento.

## Segurança — 0/4
- [ ] **06 Auditar autenticação de clientes e administradores.** Login da cliente por CPF + data de nascimento; há rate limit IP/CPF, porém falta segundo fator, sem alteração aprovada.
- [ ] **07 Verificar funcionamento real da biometria.** WebAuthn local não valida assinatura server-side. Mitigação proposta PR #124: retirar UI, ainda não publicada/homologada.
- [ ] **08 Revisar exposição de credenciais e permissões.** Não imprimir, copiar ou versionar segredos.
- [ ] **09 Validar políticas de acesso aos dados.** Conferir RLS, funções e privilégios no banco atual.

## Operação — 0/5
- [ ] **10 Conferir clientes e dados financeiros no banco atual.** Em 09/10, Supabase `sra-luck-production`: 6 clientes, 180 boletos, 5 agendamentos, 333 negociações RD, 654 contatos RD e 367 novas vendas. Contagem não constitui reconciliação de negócio.
- [ ] **11 Auditar importação completa dos funis do RD.**
- [ ] **12 Verificar rotinas duplicadas.**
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
- Projetos legados em outras duas equipes Vercel seguem conectados ao mesmo repositório, gerando status de bloqueio.
- Dev Console na Vercel atual usa `DEV_SUPABASE_URL` e `DEV_SUPABASE_PROJECT_REF` apontando para o **banco Sra. Luck Production**, embora exista Supabase dedicado ao Console. Os dois têm `dev_*` com quantidades divergentes. Não trocar referências sem migração e rollback.
- Ambientes de navegação desta auditoria não conseguiram validar HTTP dos sites; acesso funcional permanece pendente.
