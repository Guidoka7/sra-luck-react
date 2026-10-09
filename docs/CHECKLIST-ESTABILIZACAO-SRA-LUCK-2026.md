# Checklist de estabilização e entrega — Sra. Luck

Atualizado em **09/10/2026**. Escopo: Sra. Luck React e Dev Console.

**Regra para fechamento:** marcar `[x]` somente quando o critério **completo da tarefa** estiver verificado por evidência objetiva no ambiente correto. PR aberto, build verde ou deploy `READY` isoladamente não bastam. Mudanças parciais ficam como `[ ]` com notas de andamento.

**Progresso: 2/22 (9,1%).**

## Infraestrutura — 2/5
- [x] **01 Identificar os projetos de produção corretos.** GitHub, Vercel e Supabase inventariados em `AUDITORIA-INFRA-2026-10-09.md`. Confirmadas as referências dos endpoints e variáveis não secretas. A divergência de segregação do banco Console é pendência técnica **independente**, não muda a identificação do inventário.
- [x] **02 Confirmar deploy automático e acessibilidade HTTP na Vercel nova.** **Comprovação cruzada:** React PR #124 commit `d1b37d9`, preview Vercel `dpl_473p7ZhM8poJj2AyDsftV4HsUrGL` (`source: git`, `READY`); Console PR #19 commit `8153773`, preview `dpl_8YetrxydtvYMJEt1eYcE8w4YmZBJ` (`source: git`, `READY`). Domínios de produção vinculados aos projetos atuais `juntoapp` e deployments `READY`. Teste independente via GitHub-hosted runner [PR #125](https://github.com/Guidoka7/sra-luck-react/pull/125), workflow **Sra Luck Public HTTP Health**, execução `37967384577` em 09/10/2026: **4/4 HTTP 200** com Content-Type esperado — React `/` e `/api/health`; Console `/` e `/api/dev-health`. Critério desta tarefa concluído **somente para deploy Git→Vercel e HTTP público**. Não valida login ou fluxos de negócio. Os checks *legados* da Vercel seguem com erro de conta bloqueada e devem ser saneados em tarefa **05** de desativação dos serviços antigos.
- [ ] **03 Conciliar main, develop e PR #117.** GitHub confirmou que a `develop` ainda difere da `main` (53 commits adiante/10 atrás). O [PR #122](https://github.com/Guidoka7/sra-luck-react/pull/122) já reúne as duas linhas e o PR #117 (133 arquivos) e tem CI/segurança verde; os dois jobs de `pg_cron` exigidos para retirada dos crons Vercel foram verificados `active=true`, cada um com 2/2 execuções sucedidas nas últimas 72h. **Pendente**: homologação BI, revisão final, autorização de merge em `main`, integração e avanço seguro de `develop`. Não mesclar PR #117 diretamente na `main`.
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
- [ ] **12 Verificar rotinas duplicadas.** A `main` da Vercel mantém dois Vercel Cron Jobs com horários iguais aos agendadores ativos do `pg_cron`. **Comprovação do caminho pg_cron→API em 09/10/2026 11:05 UTC:** resposta no `net._http_response` retornou HTTP 200, sem timeout/erro, com payload agregado `atrasos.executado=true`, `enviadas=0`, `ignoradas=2`, `falhas=0`, `vencimentos.enviadas=0`. Registros de `pg_net` são **efêmeros** e deixaram de aparecer na consulta posterior. As duas clientes elegíveis tinham 31+ dias de atraso, sujeitos a intervalo de recorrência maior. Últimas 72h: 75 notificações registradas, 33 com push aceito (66 envios), 41 sem dispositivo e 1 falha (2 tentativas); não equivale a entrega/visualização. Dois grupos de atraso foram registrados duas vezes em 08/10, sem prova de duplicidade entregue. [PR #126](https://github.com/Guidoka7/sra-luck-react/pull/126) propõe eliminar Vercel Cron e adiciona teste e SQL de auditoria somente leitura. **A tarefa segue aberta:** CI do SHA final, merge/release autorizado, verificação ausência de Cron Vercel, operação pg_cron e não duplicidade real pós-deploy.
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
