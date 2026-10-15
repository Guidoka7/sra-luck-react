# Auditoria de integridade financeira dos boletos — 09/10/2026

**Projeto verificado:** Supabase operacional `xkoewdrblitvzxqpnvfk`. Consulta executada com sucesso **somente em leitura**, código em `qa/financeiro/qa_boletos_integridade_read_only.sql`.

## Evidências agregadas (fotografia do banco)

| Indicador | Quantidade |
|---|---:|
| Parcelas cadastradas | 180 |
| Parcelas `nao_pago` | 156 |
| Parcelas `pago` | 24 |
| Parcelas com valor negativo ou nulo | 0 |
| Parcelas com valores fracionários além de centavos | 0 |
| Recebimentos com frações além de centavos | 0 |
| Parcelas sem cliente válido | 0 |
| Numeração de parcela inválida | 0 |
| Grupos duplicados na chave (contrato, parcela) | 0 |
| Grupos duplicados em `external_charge_id` | 0 |
| Grupos duplicados em `conta_azul_id` | 0 |
| Pagas sem `data_pagamento` e sem `recebido_em` | 0 |
| Não pagas com `data_pagamento` | 0 |
| **Pagas sem `valor_recebido`** | **24** |

Somatório dos valores nominais no tipo SQL **`numeric`**: **R$ 120.606,72**. Os 24 boletos marcados como `pago` possuem valor nominal agregado de **R$ 54.999,96**. A primeira consulta mostrou que o campo `boletos.valor_recebido` estava vazio; **isso não era prova de ausência de recebimento**, pois a informação pode estar em `financeiro_recebimentos`.

### Conferência adicional de integridade interna — 10/10/2026

Uma nova consulta somente leitura demonstrou **24 recebimentos com `status_validacao='validado'` somando R$ 54.999,96**, cada qual associado a um dos 24 boletos pagos: **0 boletos pagos sem registro validado, 0 registros validados sem boleto, 0 boletos com múltiplos validados e 0 boletos não pagos com validação**. Também existem **10 recebimentos rejeitados, totalizando R$ 20.833,30**. Isso comprova uma conciliação **interna** de status e valores por conjunto de registros, mas ainda **não** substitui extrato bancário/Conta Azul e não demonstra liquidação externa.

Identificou-se um bug de relatório: indicadores de recebimento incluíam os valores dos registros rejeitados. A correção do [PR #142](https://github.com/Guidoka7/sra-luck-react/pull/142) filtra somente registros `validado` nas métricas de caixa, preservando o relatório de rejeições e comprovantes. A tarefa só é concluída após CI, deploy e homologação.

## Não corrigir sem comprovação externa

- Não fazer `UPDATE` preenchendo `valor_recebido` com `valor`; juros, multa, descontos, estornos e divergências bancárias exigem reconciliação específica.
- Não concluir que `pago` + `data_pagamento` equivale a recebimento financeiro conciliado com a Conta Azul.
- Não excluir, duplicar, reiniciar, baixar ou reabrir parcelas.
- Comparar as 24 parcelas marcadas como pagas com comprovantes/Conta Azul e datas de crédito; somente então decidir se falta metadado histórico ou há incoerência de baixa.
- A consulta comprova precisão do **armazenamento decimal**, não prova correção de cálculos de mora/multa, regras de feriado, precisão de cada formulário, integrações nem apuração do Power BI.

**Itens #10 e #13 permanecem abertos**: reconciliação com fonte externa, cálculo de encargos e feriados e homologação com Financeiro pendentes. Não alteramos banco, política ou aplicativo.
