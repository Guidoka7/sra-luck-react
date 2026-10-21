# Checklist — assistente de avanço com revisão real (QA)

Todas as alterações estão somente na `develop` até validação. A migration 152 **depende da 151** e não deve ser aplicada em produção antes dos testes em banco isolado.

## Caminhos a comprovar em QA

- Primeiro contrato sem pagamentos: mover para **Pagando parcelas**; abrir o financeiro original e conferir boletos. Sem baixa comprovada, não liberar etapa de elegibilidade.
- Contrato com parcelas suficientes: registrar solicitação via RPC original. Conferir o evento administrativo.
- Levantamento financeiro: registrar saldo, meios autorizados e taxa. Comparar com o histórico e os dados persistidos.
- Forma de quitação escolhida pelo Admin: gravar no mesmo cadastro do app com referência; **não** marcar parcelas pagas nem quitação.
- Termos futuros: abrir datas do Admin; conferir meia-hora entre 09:00 e 12:30; bloquear data/horário ocupado, fechado, passado ou sem migração 151.
- Termos assinados no passado: anexar referência ao termo realmente conferido, data e horário, previsão válida, e executar a RPC 152 apenas no ambiente de QA. Validar teto mensal, ausência de colisão, logs e preservação do saldo. Não gerar notificação indevida de novo agendamento.
- Quitação: exigir evidência financeira, usar a RPC de conciliação original, registrar referência do comprovante e comparar boletos antes/depois; se não recebeu, manter pendente e impedir liberação cirúrgica.
- Previsão: executar RPC existente, não permitir antes de hoje nem teto mensal excedido.
- Agenda cirúrgica: liberada somente pela operação existente e seus requisitos; datas e teto financeiro reais; registrar cirurgia no fluxo original.
- Visibilidade no app: `auto`, `mostrar`, `ocultar` em cada tipo. Agenda bloqueada exibida nunca deve oferecer clique para reservar.
- Auditoria / concorrência: dois administradores alterando a mesma cliente devem receber erro de versão; duas reservas simultâneas para o mesmo horário não podem ser aceitas.
- Progressão: documentos registrados antes do direcionamento permanecem históricos; próximos eventos registrados depois movem o fluxo sem uma segunda alteração manual.
- A cliente não recebe justificativa interna, nome de operador, status de migração, referências de comprovantes nem recado sobre mudança de etapa.

## Condições para GO de produção

Build do preview e testes automatizados passando, RPC 151 validada, RPC 152 validada em banco separado, backup/restauração verificados, ausência de alertas de notificação ou conciliação, revisão de permissões e aprovação objetiva dos testes acima. **Não marcar concluído somente por commit ou deploy.**
