# Recuperação da rolagem após fechar painéis

Pedido autorizado: corrigir os travamentos intermitentes que exigiam recarregar a página, mantendo as telas e os fluxos existentes.

## Causa e mudança

Modo foco e modais escreviam `document.body.style.overflow` separadamente. Um componente podia guardar `hidden` enquanto outro já bloqueava a página e restaurá-lo depois que o bloqueio original fosse encerrado. Efeitos reexecutados e saídas animadas também podiam inverter a ordem de restauração.

`src/lib/bodyScrollLock.ts` centraliza a propriedade do bloqueio por documento. Cada abertura recebe uma liberação idempotente. Só o último painel restaura os valores e prioridades de overflow anteriores; estilos não relacionados permanecem intactos. O bloqueio do modo foco agora depende somente do modo foco, sem ser recriado ao abrir regiões ou relatórios.

Aplicado aos modais de estado, relatório e cancelamentos do Marketing, ao modo foco, ao drawer de cliente, aos detalhes financeiros, às previsões e ao visualizador de boleto. Nenhuma API, dado financeiro ou regra comercial foi alterada.

Fluxo: abertura → aquisição → outros painéis podem sobrepor → saída/desmontagem libera seu bloqueio → última saída restaura a rolagem original. Estados animados permanecem protegidos até a desmontagem.

## Validação

- 11 testes específicos: seis ordens de fechamento, reexecução do modo foco com modal aberto, transição de estado para relatório, limpeza duplicada/remontagem, preservação de eixos/prioridades/estilos e 100 ciclos de abertura e fechamento com documentos independentes.
- Suite completa: 1.006 testes aprovados em 124 arquivos.
- TypeScript frontend/Worker e build aprovados.
- Verificação interativa autenticada de produção permanece pendente. Não houve remoção de autenticação nem uso de credenciais.

Base para recuperação: bfafa5b9d664584baa0c84f3389181b78ebd66e0. Reverter apenas o commit desta correção se necessário.
