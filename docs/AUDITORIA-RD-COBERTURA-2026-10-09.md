# Auditoria da cobertura RD Station — 09/10/2026

**Ambiente consultado:** Supabase `sra-luck-production` (ref `xkoewdrblitvzxqpnvfk`).  
**Método:** consultas `SELECT` agregadas sobre tabelas operacionais, metadados de agendadores e definições SQL sanitizadas. **Nenhuma importação, disparo HTTP, migração ou alteração de dados foi executada.**

Consulta de diagnóstico reproduzível: `qa/rd/auditoria_cobertura_rd_read_only.sql` (executada com sucesso em 09/10). O monitor deve tratar as contagens como snapshots, não como números garantidos para o futuro.

## 1. Esclarecimento da diferença entre 87 e o total atual

- A importação **manual** iniciada em 08/10/2026 20:06 UTC registrou `totalRd=87`, `criadas=87`, `erros=0`. Isso foi **uma execução**, não o total acumulado nem uma quota de 87.
- Quatro execuções agendadas concluídas entre 08/10 e 09/10 importaram novos registros, além de webhooks. O pré-cadastro atual possui **371 vendas**, todas com `rd_station_id` e 371 IDs distintos.
- 370 vendas permanecem em `aguardando_cadastro` e 1 em `aguardando_boletos`; somente 1 está vinculada a cliente do aplicativo.
- `novas_vendas` não é o espelho do CRM. A importação conserva a seleção de **9 funis e etapas**, com status configurado `qualquer` e `todosFunis=false`; não aumentar o escopo automaticamente.

## 2. Cobertura do espelho amplo do RD — divergência relevante

- `crm_funis` contém **15 funis** do catálogo do RD (atualizado em 09/10 às 03:01 UTC).
- `crm_rd_negociacoes` foi observado com **401–405** negociações durante a investigação e com negócios de **8 funis**. Os totais variaram em decorrência de operações normais do sistema; não são snapshot transacional da API RD.
- Dos 371 IDs RD já presentes no pré-cadastro, **337 não estão no espelho**, 34 existem em ambas. Não significa que 337 vendas não foram importadas: elas estão em `novas_vendas`, mas faltam na outra tabela analítica.
- A concentração está nos dois funis selecionados:
  - **Arquivos de Contratos Brasília**: 281 vendas no pré-cadastro, 18 no espelho, 263 vendas sem correspondência no espelho.
  - **LIBERAÇÃO DE VOUCHER**: 87 vendas no pré-cadastro, 13 no espelho, 74 sem correspondência.
- Entre os nove funis selecionados, quatro têm vendas no pré-cadastro, e cinco estavam vazios no momento da consulta. Funis sem registros **não provam** erro de importação; podem estar sem negócios elegíveis.
- Esses números isoladamente **não** certificam a cobertura de todos os 15 funis; uma leitura completa do RD e a marcação de varredura concluída são necessárias.

## 3. Estado da varredura do espelho — execução ainda não homologada

`integracao_catalogos`, `provedor='rd_station'`:
- `crm_contagens`: atualização em **01/10 12:50 UTC**, `erro=ESPELHO_MIGRADO_INCOMPLETO`, `modo=incremental`, `concluidaEm=1970-01-01T00:00:00Z`, `ultimaCompletaEm=null`; **nenhuma varredura completa recente comprovada**.
- `crm_importacao_progresso`: rodada iniciada em 08/10 20:06 UTC, campo `concluidaEm=null`, índice 1; atualizada pela última vez em 09/10 03:16 UTC. Este marcador não é igual ao histórico `integracao_importacoes`; uma execução no histórico pode constar concluída enquanto o progresso global continua pendente.
- `integracoes-crm-continuacao`: job `pg_cron` **ativo a cada 15 minutos**. Em 09/10 cerca de 18:18 UTC, registrava **307 execuções SQL sucedidas nas últimas 72 horas**, mas o despacho `sra_internal.scheduler_requests` tinha **somente uma chamada** a `/api/cron/integracoes/crm` (08/10 20:41 UTC, HTTP 2xx confirmado), sem novos despachos comprovados após esse horário.
- `integracoes_crm_ha_trabalho()` retornou **true**. A política de despacho CRM tinha `manual_pause=false`, `daily_limit=24`, `min_interval_seconds=120`, nenhum erro consecutivo e último despacho de 08/10.
- O procedimento `public.integracoes_disparar_continuacao_crm()` **atualmente instalado** é diferente do código documentado na migration 126: invoca `sra_internal.scheduler_check()`, `integracoes_disparar_fila_rd()` e, condicionando ao `crm_importacao_progresso`, chama `sra_internal.scheduler_dispatch('/api/cron/integracoes/crm')`. **Não é correto afirmar que não faz HTTP apenas por não conter `net.http_post` diretamente**: o despacho usa essa chamada na função interna.
- O agendador retorna `succeeded` quando a função SQL termina; **isso não comprova que uma chamada HTTP ocorreu, que o Worker terminou ou que o espelho foi atualizado**. Há evidência de descompasso entre execução SQL, despachos HTTP e avanço do espelho; a causa exata da ausência de despachos repetidos ainda precisa de investigação controlada.
- A função instalada **não contém uma condição independente de contagem/espelho pendente** antes do retorno antecipado por importação concluída, mesmo quando `integracoes_crm_ha_trabalho()` indica trabalho. Isso é um risco de a cobertura nunca se completar após a importação. Documentação da arquitetura e função instalada divergem. 
- O desenho atual já inclui limites para proteger Supabase Free e limites de API RD: NÃO substituir essa função por chamadas ilimitadas ou incrementar cron sem medir orçamento de execuções e histórico de falhas.

## 4. Pendências abertas do pré-cadastro

| Tipo | Registros abertos |
| --- | ---: |
| `campos_ausentes` | 371 |
| `status_nao_ganha` | 21 |
| `ganha_fora_do_funil` | 17 |
| `duplicidade_possivel` | 8 |
| **Total** | **417** |

Há ainda uma pendência de execução `RD_ACCESS_TOKEN_MISSING` **resolvida** após duas ocorrências em 08/10. Os logs de execuções subsequentes atestam que o token pôde ser utilizado, mas novas renovações futuras precisam ser monitoradas.

Contagem dos **371** pré-cadastros:
- sem CPF: **371**;
- sem valor do contrato: **371**;
- sem quantidade de parcelas: **371**;
- sem vendedora textual: **279**;
- sem e-mail: **96**;
- sem telefone: **13**;
- sem fonte e sem campanha: **9** em cada campo.

**Distinção crucial:** os dois funis com mais vendas têm CPF e valor do contrato **explicitamente configurados como `ignorar`** no mapeamento por funil. Portanto, grande parte dessa ausência é consequência da configuração operacional vigente, não prova de falha de API. A RPC `rd_recalcular_pendencias_venda` classifica campos obrigatórios ausentes, independentemente de consultar `integracoes_config`; a equipe precisa distinguir “dado não coletado por opção” de “dado que deveria ter sido coletado”, sem silenciar a necessidade de completar o cadastro.

As 279 vendas sem vendedora textual **possuem `rd_owner_id` preenchido**; no entanto, o responsável do RD pode ser SDR/gestor, e não a vendedora que fechou. **Não converter `owner_id` automaticamente em vendedora** sem regra de atribuição autorizada. Apenas 3 vendas têm `vendedora_id` local preenchido.

## 5. Plano de correção, sem aumentar carga descontroladamente

1. **Separar os dois fluxos:** manter pré-cadastro filtrado com 9 funis/etapas, enquanto a contagem/espelho deve representar os 15 funis. Não mudar os filtros de vendas silenciosamente.
2. **Diagnosticar despachante:** revisar a definição e a versão da função `integracoes_disparar_continuacao_crm`, a função interna de `scheduler_allowed` e por que o `pg_cron` termina com sucesso sem novo `scheduler_requests`. Registrar status HTTP agregado, não segredos/corpos.
3. **Recuperar o progresso do espelho:** preparar migration aditiva **somente depois de verificar backups recuperáveis e plano de rollback**, para que o agendador tenha condição de trabalho separada para contagens incompletas, com orçamento explícito e limite de despachos. Evitar reset manual de cursor/limpeza de tabelas.
4. **Executar uma rodada piloto**, limitada a um funil e em ambiente isolado, medindo páginas RD, tempo, taxa de erro HTTP, volume de escrita e carga Supabase.
5. **Concluir varredura completa dos 15 funis**, conferindo integridade e rechecando a taxa de correspondência do espelho vs vendas; não declarar 100% a partir de contagens parciais.
6. **Revisar mapeamento de campos** com responsáveis por CRM/Comercial/Financeiro: CPF, contrato, parcelas e vendedora; ajustes por funil, evitando preencher informação inexistente e preservar alterações locais.
7. **Homologar** uma lista amostral de vendas no Admin e relatórios de Power BI, verificando filtros e progresso sem duplicidade.

**Nenhuma tarefa ampla do checklist é concluída com esta auditoria.** Banco e produção ficaram inalterados. O deployment React ainda está no commit anterior `cd3fdc3`; o PR #126 está mesclado na `main`, mas não há publicação comprovada da correção dos crons da Vercel, bloqueada por quota 402 no momento da tentativa.
