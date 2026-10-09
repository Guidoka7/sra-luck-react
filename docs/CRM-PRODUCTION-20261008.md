# CRM — correção operacional de produção em 08/10/2026

## Resultado verificado

O projeto Supabase de produção `xkoewdrblitvzxqpnvfk` passou a executar os agendadores da migration 126. O Vault usa um segredo exclusivo do cron, gerado dentro do banco, e o destino `https://sra-luck-react-tan.vercel.app`. Uma chamada real do Supabase para o endpoint de produção retornou HTTP 200; a mesma chamada sem autorização retornou HTTP 401 da aplicação.

As oito rotinas do banco antigo `sbohknqapprimtspczio` foram desativadas depois da conferência dos destinos da aplicação e do Console. O banco antigo e seus dados foram preservados. O projeto `junto-app` e o banco de desenvolvimento não foram alterados.

A validação incremental manual executou uma página de até cinco negociações e cinco contatos do RD. Após ajustar o formato DateTime do RDQL e usar `sort[created_at]` nos contatos, dois testes reais na mesma janela retornaram HTTP 200 e cinco registros por recurso. A segunda execução manteve o espelho em cinco negociações e cinco contatos: os upserts não duplicaram os registros. O resultado foi persistido em `integracao_catalogos`, chave `crm_validacao_segura`, com `varreduraCompleta: false`.

**A importação automática e o provedor RD permanecem desligados. A amostra de dez registros não constitui um espelho completo nem uma validação de importação financeira.** Clientes, vendas e cursores da carga completa não foram criados ou avançados pelo diagnóstico.

O diagnóstico foi testado em Preview, usando o Supabase de produção e as credenciais existentes do backend. Os acessos temporários à Preview foram revogados. As proteções do banco já estão em produção; o código do novo endpoint está nesta branch, baseada em `develop`, sem promoção de aplicação ou alteração de `main`.

## Agendadores após a correção

| Rotina | Frequência e condição |
| --- | --- |
| Agenda v46 | Gatilho nas alterações relevantes + diariamente às 00:05 de Brasília |
| Fila de webhooks RD | Gatilho por lote inserido + diariamente às 03:20; continuação confere retentativas devidas |
| Sincronização de integrações | Diariamente às 03:07; somente com provedor ativo |
| Continuação CRM | A cada 15 minutos; somente com importação e provedor ligados e trabalho pendente |
| Limpeza técnica | Diariamente às 00:30 |

As outras quatro rotinas diárias de notificações e autenticação no banco novo foram mantidas. A configuração corresponde a **104 execuções locais de cron por dia**: 96 verificações curtas de continuação + oito rotinas diárias. É uma projeção da configuração, não uma medição de um novo período completo de 24 horas. Não significa 104 chamadas HTTP ou importações do RD.

## Proteções adicionadas

`supabase/migrations/20261008120313_scheduler_crm_guardrails.sql` instala tabelas privadas em `sra_internal`, travas para concorrência e o monitoramento `public.integracoes_monitoramento()`, executável somente por `service_role`.

| Caminho autorizado | Limite diário | Intervalo mínimo |
| --- | ---: | ---: |
| /api/cron/integracoes | 2 | 300 segundos |
| /api/cron/integracoes/crm | 24 | 120 segundos |
| /api/cron/integracoes/rd-webhooks | 48 | 60 segundos |

Os limites usam o dia em America/Sao_Paulo. O monitor acompanha **as requisições expedidas pelo novo dispatcher**, não todas as chamadas HTTP do banco. Testes manuais feitos diretamente com pg_net não entram nesses contadores.

Uma resposta 401/403 interrompe novos disparos daquele caminho até correção e liberação por operador. Três falhas consecutivas iniciam uma pausa de uma hora. Timeout, resposta ausente depois de dois minutos, status não 2xx e campo `erro` no retorno são falhas. O bloqueio preventivo também considera tamanho do banco acima de 350 MiB ou crescimento acima de 64 MiB em 24 horas, conforme as amostras disponíveis. Esses valores são limites conservadores locais, não uma garantia da cota total da organização.

Alertas ficam no histórico privado e em `integracao_eventos` com `event_type = scheduler_alerta`; não há envio externo por email ou WhatsApp. O monitor expõe códigos, volume, fila, tamanho, últimas importações e contagens do espelho, sem headers, tokens ou conteúdo pessoal. A limpeza retém cron por três dias, respostas pg_net por um dia, requisições técnicas por sete dias, alertas por trinta dias e amostras por sete dias.

A fila permanece durável quando uma rajada é adiada pelo intervalo mínimo ou pelo limite. O trigger é por instrução, usando transition table, e a continuação de quinze minutos tenta novamente os jobs devidos.

## Catálogos migrados

O catálogo legado indicava 25.694 negociações e 36.749 contatos concluídos, embora ambas as tabelas de espelho estivessem vazias. A migration `20261008122343_reconcile_migrated_crm_catalogs.sql` preservou os catálogos anteriores em checkpoint privado e marcou o espelho como incompleto. Uma amostra pequena não deve fazer o carregador entender que os dados históricos já foram importados.

Essa correção não inventa contagens do RD, não ativa importação e não altera registros financeiros. O erro técnico `ESPELHO_MIGRADO_INCOMPLETO` identifica a necessidade de uma carga inicial deliberada.

## Integridade dos dados de negócio

A comparação com o banco antigo confirmou:

| Conjunto original | Registros originais encontrados no novo banco |
| --- | ---: |
| Clientes | 4 / 4 |
| Boletos | 120 / 120 |
| Carnês | 1 / 1 |
| Comissões | 1 / 1 |
| Colaboradores | 5 / 5 |
| Agendamentos | 2 / 2 |
| Recebimentos financeiros | 10 / 10 |
| Solicitações | 1 / 1 |
| Vendas arquivadas em backup | 865 / 865 |

A tabela principal de novas vendas estava vazia nos dois bancos. As 865 linhas do backup têm hashes de conteúdo idênticos. Não faltam IDs nos conjuntos acima nem colunas originais nas tabelas comparadas. O banco novo possui registros operacionais adicionais.

Três clientes mantêm conteúdo idêntico; um cliente possui atualizações financeiras e de agenda posteriores à migração. Também existem diferenças em campos de pagamento dos boletos e valores do carnê/comissão. Elas já existiam antes desta intervenção. Não foram sobrescritas pelo estado antigo. Esta verificação confirma presença dos registros comparados; não substitui uma auditoria financeira de cada alteração.

## Fontes e ordem de aplicação

Esta branch parte de `develop`. Em 08/10, `main` já continha o PR #113, enquanto `develop` ainda não continha todas as mudanças desse PR. **Não promover esta Preview nem fazer uma substituição integral de produção pela branch develop.** Antes de um release da aplicação, reconciliar os commits de redução de carga já presentes em main. As migrations 125/126 abaixo são as versões originais desse PR, sem alteração.

Para um ambiente que ainda não possui as correções:

1. Conferir as migrations 065/091/117/118/120/122/123/125 e o runtime compatível do PR #113.
2. Executar `supabase/operations/crm_checkpoint_20261008.sql` **antes** da migration 126. Trata-se de checkpoint de configuração e metadados, não backup integral dos dados de negócio.
3. Aplicar a migration 126 original e a migration de guardrails.
4. Configurar o Vault usando `supabase/operations/configure_production_cron_vault.sql` somente no destino de produção indicado.
5. Confirmar HTTP 200 autorizado, HTTP 401 sem autorização e importação desligada.
6. Conferir a fonte antiga e só então executar `supabase/operations/pause_legacy_schedulers_20261008.sql` no banco antigo indicado.
7. Reconciliar os catálogos somente se o espelho estiver vazio.
8. Fazer a validação manual limitada, sem ativar o cron de importação.

Em produção essas etapas já foram executadas. Não reaplicar scripts de configuração em outro projeto por semelhança de nome.

## Contrato do diagnóstico

`GET /api/cron/integracoes/crm/validar` retorna o monitor seguro. `POST` recebe JSON vazio ou `{ "desde": "<ISO 8601>" }`, com janela máxima de sete dias e data não futura. Ambos exigem a autorização do cron. O POST exige trava exclusiva e lê somente uma página de cinco itens por recurso. Um filtro recusado ou ignorado encerra o teste; não há expansão para carga integral.

Os registros precisam possuir `updated_at` dentro da janela pedida. O POST grava somente o espelho e um resumo sem dados pessoais. Um token vencido permite uma única renovação OAuth, armazenada cifrada pelo mecanismo existente. Há timeout de vinte segundos por chamada ao RD.

## Verificação e reversão

- 15 testes de unidade/API passaram, incluindo autorização, limite de dez itens, trava, janela, formato do filtro, renovação OAuth, rejeição sem fallback, filtro ignorado e falha por recurso.
- TypeScript estrito do módulo de orquestração passou.
- Build completo da Preview concluiu com TypeScript 5.9.3.
- Os testes SQL executaram em transação com rollback; comprovaram allowlist, pausa manual, intervalo mínimo, limite diário, ausência de resposta, cooldown após três falhas, pausa em 401 e restrição de acesso. Nenhuma resposta simulada permaneceu no banco.
- Dois testes reais limitados retornaram HTTP 200 e persistiram cinco negociações/cinco contatos sem duplicação.

Checkpoints privados: `crm_safety_20261008_before_126`, `crm_safety_20261008_old_scheduler_paused` e `crm_safety_20261008_stale_catalogs`.

`supabase/rollback/scheduler_crm_guardrails_rollback.sql` restaura os disparadores conhecidos, preservando a frequência da migration 126 e o histórico privado. Ele remove as proteções adicionais de volume/falha; usar somente após revisar a causa da reversão. Não reativa o banco antigo.

`supabase/rollback/reconcile_migrated_crm_catalogs_rollback.sql` protege progresso posterior: depois de uma validação real, não restaura automaticamente marcadores históricos de carga completa. O rollback original da migration 126 está disponível no repositório, mas aumenta novamente a frequência de cron e exige revisão operacional.

Para liberar um caminho depois de corrigir a causa de uma pausa, um operador com acesso SQL pode limpar `manual_pause`, `paused_until` e `consecutive_failures` **daquela política**. Confirmar o destino e a autenticação antes dessa liberação.

## Pendência deliberada

O diagnóstico comprova leitura incremental e persistência idempotente de uma amostra. A carga completa continua pendente, com cursor histórico preservado e nenhum cliente/venda criado automaticamente. Reativar a importação agora acionaria um bootstrap histórico, e não apenas a amostra testada. O próximo release deve reconciliar develop/main e planejar esse bootstrap em lotes com as políticas de volume, falha e tamanho já instaladas.

