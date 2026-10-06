# Webhook do RD Station — fila durável e fim dos timeouts de 300 s (06/10/2026)

Código: `worker/rd-webhook-fila.ts`, `worker/rd-station-readonly.ts` (autenticação), `api/index.ts`
(contexto da Vercel). Banco: `supabase/migration_125_rd_webhook_fila.sql`. RD continua **somente leitura**.

## 1. O que aconteceu (29/09 a 01/10/2026)

A Vercel registrou ~16,3 mil `Task timed out after 300 seconds` (39,2% das invocações do `sraluckapp`),
principalmente em `POST /api/integrations/rd-station/webhook` (a Vercel mostra tudo como `/api/index`).

### Causa raiz

1. **O contexto de segundo plano nunca chegava ao Worker na Vercel.** A entrada Web Standard
   (`export default { fetch(request) }`) não recebe `ctx`. `api/index.ts` chamava
   `handleRequest(request)` sem contexto → `worker.fetch(..., undefined)` → o webhook caía no
   `await tarefa` e processava a negociação **dentro** da requisição HTTP. O mesmo valia para o cron
   (`/api/cron/integracoes`, `/api/cron/integracoes/crm`) e para a sincronização manual. A API oficial
   é `waitUntil` de `@vercel/functions`.
2. **Cada evento fazia trabalho O(N).** `importarDoWebhook` chamava `carregarIndice`, que lê **todas**
   as vendas (19.703 em 06/10), todos os clientes e o histórico de edições, a cada evento.
3. **Disputa pelo limite do RD.** O RD aceita 120 consultas/min por conta. Webhook (2 GETs por evento) e
   importação agendada (~90/min) dividiam a mesma fila de ritmo por instância (`vezDoRd`, 650 ms entre
   chamadas) e, num 429, **todas** as chamadas da instância esperavam até 30 s (duas vezes). Com dezenas
   de webhooks simultâneos na mesma instância (Fluid compute), a fila de espera passava de minutos.
   Nenhuma chamada ao RD tinha prazo: conexão presa = função presa até 300 s.
4. **Rajadas do próprio RD.** Em 25/09–01/10, das 11.388 entregas gravadas, **7.785 (68%) repetiam a
   mesma versão da negociação** (mesmo `updated_at`; em 2.352 de 2.453 versões o documento era
   byte a byte idêntico) com `transaction_uuid` diferente, a **~0,2 s** uma da outra (até 35 vezes a
   mesma versão; até 310 eventos da mesma negociação num dia). A idempotência era só por
   `transaction_uuid` e era verificada **depois** do processamento, então cada repetição fazia tudo de
   novo, em paralelo com as outras.

### Por que ~16 mil timeouts

Rajadas de eventos (737 eventos/68 negociações na pior hora, 29/09 13h UTC) × processamento completo
por evento × fila de ritmo do RD compartilhada com a importação de "todos os funis" (rodadas de ~160 s,
até 226 s, a cada 5 min) × esperas de 429 de até 60 s × chamadas sem prazo. As funções empilhavam até
300 s. As que morriam no meio não gravavam nada (32 execuções de webhook ficaram "em_andamento" para
sempre em 01/10), e o uso do plano da Vercel estourou (projeto pausado em 30/09).

### Perguntas respondidas (dados de produção, somente leitura e agregados)

| Pergunta | Resposta |
|---|---|
| Quantos webhooks registrados? | **3** (um por evento: `crm_deal_created/updated/deleted`), mesma URL. Em 183 execuções de `garantirWebhooksRd` (29/09–01/10) o resultado foi sempre 3 "mantidos", nunca criado/atualizado. |
| Assinatura duplicada? | **Não há evidência.** `crm_deal_created` chegou exatamente 1 vez para cada uma das 365 negociações; uma assinatura duplicada daria 2. A partir de agora `garantirWebhooksRd` registra `RD_WEBHOOK_SUBSCRIPTION_DUPLICATE` se aparecer. |
| O RD reenviava por 503/timeout? | As repetições medidas são **rajadas** (mediana 0,2 s, menor que o próprio processamento), não reenvio com backoff. Algumas versões reapareceram horas/dias depois (até 6 dias), compatível com reenvio, mas são minoria. A política de reenvio do RD não é documentada publicamente; as falhas que morreram em 300 s não deixaram registro para medir. |
| O sistema disparava novos requests? | Só o pg_cron (a cada 5 min, importação; a cada 15 min, sincronização). Nada recursivo: o webhook não chama o App nem escreve no RD. |
| Cron e webhook nas mesmas negociações? | **Sim**, ao mesmo tempo e no mesmo limite de 120/min do RD. A venda nunca duplicou (`novas_vendas.rd_station_id` UNIQUE). |
| Um evento gerava importação completa? | Não. Mas gerava uma leitura completa do índice de duplicidade (O(N)) e uma linha em `integracao_importacoes`. |
| Processamento O(N) por evento? | **Sim** (`carregarIndice` a cada evento). Agora: negociação já importada (o caso comum) lê só a própria venda (`carregarIndiceDaNegociacao`, O(1)); negociação nova usa o índice completo, lido no máximo uma vez por rodada da fila. |

Achado lateral: o `upsert` em `integracao_eventos` com `onConflict: "provedor,event_id"` falhava
sempre em silêncio (o índice único é parcial, migration_045) — nenhum evento de webhook era registrado
ali. `registrarEvento` passou a usar insert (repetição = 23505 ignorado).

## 2. Fluxo antigo

```
RD → POST webhook → autentica → processarWebhookRd (na requisição, sem ctx na Vercel):
     dedupe por transaction_uuid (só se já tivesse terminado antes) → GET deal → GET contato
     → carregarIndice (todas as vendas) → processa → crm_vendas_entrada → 200
     (até 300 s; morreu no meio = nada gravado, RD manda de novo)
```

## 3. Fluxo novo

```
RD → POST /api/integrations/rd-station/webhook
     → autentica (x-sra-luck-rd-key | x-rd-webhook-key, tempo constante; nunca pela URL) → 401
     → JSON + estrutura mínima (crm_deal_*, document.id) → 400
     → INSERT integracao_fila (chave = versão do evento) ── falhou → 503 (RD reenvia; nada se perde)
                                                         ── duplicada → 200 { duplicado: true }
     → 202 { processamento: "fila" }      (2 consultas ao banco; centenas de ms)
     → waitUntil(drenagem curta, 20 s)    (uma por instância; nunca dentro da resposta)

pg_cron a cada minuto → integracoes_disparar_fila_rd() → só se houver job devido
     → POST /api/cron/integracoes/rd-webhooks → 202 → waitUntil(drenagem, 45 s)

drenagem: trava "rd_webhook_fila" (uma por vez) → integracao_fila_rd_reivindicar(10, lease 120 s)
     → por job (prazo 30 s): GET deal v2 → índice (só a venda, se já importada; completo 1x por rodada,
       se nova) → importarDoWebhook
       → novas_vendas (UNIQUE rd_station_id) → pendências (RPC idempotente) → crm_vendas_entrada
     → concluída; eventos anteriores da mesma negociação: cancelada (SUPERADO_POR_EVENTO_MAIS_RECENTE)
     → erro transitório: pendente + backoff (30 s, 2 min, 8 min, 30 min, 30 min)
     → erro permanente ou 6ª tentativa: erro (dead-letter) + pendência negociacao_com_erro
     → 429/timeout do RD: encerra a rodada; o resto volta sem gastar tentativa
```

## 4. Garantias

- **Persistência antes do 2xx**: só responde 202/200 com o evento gravado; falha de gravação = 503.
- **Idempotência no banco**: `integracao_fila.chave_idempotencia` UNIQUE com a versão do evento
  (`evento + negociação + SHA-256 do documento`, que inclui `updated_at`). Mesmo `transaction_uuid`
  repetido ou rajada idêntica com outro `transaction_uuid` = um job. A venda: `rd_station_id` UNIQUE.
  `crm_vendas_entrada`: UNIQUE por `transaction_uuid`. Pendências: RPC que só soma ocorrência.
- **Concorrência**: uma drenagem por vez (`integracao_tentar_trava`); no banco, no máximo um job
  "processando" por negociação (advisory lock + `FOR UPDATE SKIP LOCKED`); conclusão cercada por
  `estado = processando AND tentativas = N` (quem perdeu o lease não sobrescreve).
- **Fora de ordem**: processa o evento mais novo de cada negociação relendo a negociação **atual** no RD.
  Sem a leitura (última tentativa ou 404), evento mais antigo que `novas_vendas.rd_updated_at` não
  grava nada.
- **Sem loop**: máximo 6 tentativas; erro permanente (`PAYLOAD_INVALIDO`, `RD_HTTP_400/422`) não repete.
- **Limites**: chamadas ao RD com prazo de 20 s, inclusive a leitura do corpo (`RD_TIMEOUT`; corpo
  cortado nunca vira "página vazia"); job com prazo de 30 s; rodada de 20 s (após webhook) ou 45 s
  (cron); trava de 120 s. Nada perto dos 300 s.

## 5. Também corrigido no mesmo caminho

- `api/index.ts` entrega `{ waitUntil }` de `@vercel/functions` ao Worker: cron e despacho de push
  passam a rodar em segundo plano como foram desenhados. `server/serve.mjs` (Coolify) chamava o
  objeto exportado como função; agora chama `handler.fetch`.
- Sincronização manual (`/rd-station/sync` e `/importar`) e reprocessamento de execução: rodada com
  orçamento de 75 s (antes 200 s). Continua síncrona porque a tela mostra o resultado da etapa; a
  importação é em etapas e continua de onde parou.
- Logger: UUIDs (requestId, jobId, transaction_uuid) não são mais mutilados pela regra de telefone; a
  requisição reconstruída pelo Worker mantém o requestId (logs da rota e `http.request` batem).

## 6. Operação

Logs (sem segredo nem dado pessoal): `RD_WEBHOOK_RECEIVED`, `RD_WEBHOOK_DUPLICATE`, `RD_WEBHOOK_QUEUED`,
`RD_WEBHOOK_REJECTED` (statusCode + reason), `RD_JOB_STARTED`, `RD_JOB_COMPLETED` (result, superseded,
durationMs), `RD_JOB_RETRY` (code, nextRetryInMs), `RD_JOB_FAILED`, `RD_JOB_CLAIM_FAILED`,
`RD_WEBHOOK_SUBSCRIPTION_DUPLICATE`. Campos: requestId, jobId, dealRef, transactionRef, attempt.

```sql
-- Situação da fila
select estado, count(*), min(created_at), max(updated_at) from integracao_fila
 where provedor = 'rd_station' and operacao = 'webhook_negociacao' group by 1;
-- Dead-letter (também aparece como pendência negociacao_com_erro no Dev Console)
select grupo, tentativas, ultimo_erro, updated_at from integracao_fila
 where provedor = 'rd_station' and operacao = 'webhook_negociacao' and estado = 'erro' order by updated_at desc;
```

Reprocessar uma negociação em erro: Dev Console › Pendências › Reprocessar (relê no RD; não duplica).

## 7. Publicação e rollback

1. Aplicar `migration_125` no Supabase (antes do App). Testar com `supabase/tests/rd_webhook_fila_125.sql`.
2. Publicar o App. Nenhuma variável de ambiente nova.
3. Conferir nos logs `RD_WEBHOOK_QUEUED` com `durationMs` baixo e `RD_JOB_COMPLETED`.

Rollback: voltar o App para a versão anterior e rodar `supabase/rollback/migration_125_rollback.sql`.
Jobs pendentes na fila não são processados pela versão anterior; a importação agendada relê as
negociações na passada seguinte.
