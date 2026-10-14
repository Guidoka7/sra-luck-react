# Reparcelamento financeiro — regra atualizada em 14/10/2026

A operação informa a quantidade, o valor e o próximo vencimento do novo plano. Não há abatimento automático de pagamentos antigos. O total é a soma das novas parcelas: por exemplo, 60 × R$ 609,24 = R$ 36.554,40.

Quatro parcelas antigas pagas e um novo plano de 60 geram exatamente 60 parcelas atuais (1/60 a 60/60), **não 64 e não 56**. As pagas antigas permanecem visíveis no administrativo e seus comprovantes/IDs são preservados: **não apagar/renumerar boletos históricos**. Apenas o plano atual aparece no app e conta para elegibilidade. Em 60x com regra de 80%, são necessárias 48 pagas atuais.

O card original mantém carta, início, quantidade e valor original. Alterações aparecem em subcard com nova carta (quando aplicável), novo valor de parcela, quantidade e próximo vencimento. O resumo usa o total atual e não soma pagamentos do plano anterior.

Flex e Personalizado continuam disponíveis. Faixas com valores explícitos definem o total. Uma última faixa automática distribui o total informado pela operação.

A API nova usa `previa_reparcelamento_manual` e `salvar_reparcelamento_manual` (migration 150), com bloqueio, assinatura, idempotência e preservação do original. O cálculo legado com abatimento automático foi retirado dos caminhos do drawer; clientes de versão antiga devem atualizar a página. Cobranças externas e pagamentos em conferência precisam ser resolvidos antes de substituir títulos.

Os testes usam transações revertidas; nenhuma atualização retroativa de contrato real é feita pela publicação.
