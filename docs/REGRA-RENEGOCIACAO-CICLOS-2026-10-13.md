# Regra de renegociação financeira — decisão validada em 13/10/2026

## Regra comercial

Uma renegociação **encerra a versão anterior do contrato e inicia uma nova sequência de parcelas**.
Exemplo: quatro parcelas pagas no contrato anterior, renegociação para 60x:
- Novo contrato: **60 parcelas (1/60 até 60/60)**, não 64 e não 56.
- Crédito financeiro: valores efetivamente quitados na versão antiga devem abater o saldo renegociado, sem crédito em duplicidade e observando juros, multa, descontos e baixa parcial.
- O valor do novo plano precisa considerar a carta, a taxa e o crédito de pagamentos efetivamente elegíveis. O novo valor de cada parcela depende do saldo apurado. Não inventar valor de parcela.
- Histórico: pagamentos, comprovantes, títulos, baixas, datas e vínculos com Conta Azul do plano antigo devem permanecer íntegros e acessíveis, sem voltar como cobranças ativas.
- Valores em conferência e pagamentos não conciliados precisam de revisão antes de renegociar; não contá-los como saldo quitado automaticamente.
- Limite de 1..240 parcelas por contrato novo.

## Bloqueio preventivo

A RPC `salvar_plano_financeiro_cliente_v2` implantada em produção opera em ciclo único e **NÃO** implementa essa regra.
O campo legado `novoParcelamento` calculava `parcelas_protegidas + novas` (4+60=64), resultando em contrato incorreto.
Até a implantação versionada, a API passa a rejeitar o campo legado e uma solicitação de novo contrato.
O reagendamento de datas dentro do plano atual continua a usar a RPC v2 com `p_parcelas_em_aberto=null`.

## Pré-requisitos para a operação

1. Modelo de ciclos: versão ativa por cliente; boletos vinculados à versão do contrato. Unicidade por `cliente_id`, `versao` e `numero_parcela`.
2. RPC atômica com bloqueio por cliente e idempotência: faz encerramento lógico do ciclo antigo, calcula crédito a partir de recebimentos conciliados, cria somente 1..N novas parcelas e registra as versões, sem apagar boletos anteriores.
3. Ajustar consultas e rotinas de cliente, financeiro, relatórios, agenda, elegibilidade, mapa, notificações, conciliações, recebimentos e integrações Conta Azul, que atualmente fazem buscas por cliente sem filtrar a versão ativa.
4. Os gatilhos e constraints em produção precisam ser homologados: há FKs para `boletos.id`, inclusive `ON DELETE RESTRICT` e `CASCADE`, portanto **não apagar/renumerar boletos históricos**.
5. QA em banco separado, incluindo casos de 4 antigas quitadas + novo 60, datas 30/31, comprovantes, pagamento parcial, em conferência, baixa externa, idempotência e rollback.
6. Reconciliação individual do ajuste já registrado em produção com 64 parcelas (4 protegidas + 60 solicitadas), sem alteração automática.

**Este PR não deve ser apresentado como renegociação homologada.** Não fazer deploy de modelo parcial nem atualizar contratos reais sem teste e autorização.
