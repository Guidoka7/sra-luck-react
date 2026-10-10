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

Somatório de valores nominais no tipo SQL **`numeric`**: **R$ 120.606,72**. Destes, parcelas marcadas como `pago` possuem valor nominal agregado **R$ 54.999,96**, mas isso **não significa recebimento confirmado nesse montante**: todas as 24 baixas têm `data_pagamento` e não possuem `valor_recebido` nem `recebido_em`. Os dados podem refletir uma importação histórica ou fluxo anterior que não preenche esses campos. Não há prova nesta auditoria de valores efetivamente liquidados pelo banco/Conta Azul.

## Não corrigir sem comprovação externa

- Não fazer `UPDATE` preenchendo `valor_recebido` com `valor`; juros, multa, descontos, estornos e divergências bancárias exigem reconciliação específica.
- Não concluir que `pago` + `data_pagamento` equivale a recebimento financeiro conciliado com a Conta Azul.
- Não excluir, duplicar, reiniciar, baixar ou reabrir parcelas.
- Comparar as 24 parcelas marcadas como pagas com comprovantes/Conta Azul e datas de crédito; somente então decidir se falta metadado histórico ou há incoerência de baixa.
- A consulta comprova precisão do **armazenamento decimal**, não prova correção de cálculos de mora/multa, regras de feriado, precisão de cada formulário, integrações nem apuração do Power BI.

**Itens #10 e #13 permanecem abertos**: reconciliação com fonte externa, cálculo de encargos e feriados e homologação com Financeiro pendentes. Não alteramos banco, política ou aplicativo.
