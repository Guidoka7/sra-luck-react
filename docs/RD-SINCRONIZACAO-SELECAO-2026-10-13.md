# Sincronização RD — seleção e leitura incremental

Pedido autorizado em 13/10/2026: limpar Aguardando cadastro e importar somente as negociações dos funis, etapas e filtros escolhidos no Dev Console.

## Limpeza executada

- Excluídas 1.226 vendas aguardando cadastro sem cliente vinculado (498 ganhas, 699 perdidas, 29 em andamento).
- Excluído também um perfil manual sem contratos, carnês, parcelas, agendamentos, recebimentos ou vínculos externos, após confirmação específica.
- Conferência posterior: 8 perfis restantes, 292 boletos preservados e zero importações pendentes.
- Cópia de recuperação privada salva fora do repositório. Nenhum dado pessoal foi incluído neste documento.

## Regras de importação

- Sem funil selecionado, nada é importado. Todos os funis exige seleção explícita.
- Ganhas = won; Perdidas = lost; Ambas = won e lost. O antigo “qualquer” é normalizado para Ambas. Em andamento, pausadas e status desconhecido não entram.
- A validação local aplica a seleção mesmo se a resposta do RD contiver negociações fora dos filtros. Contatos desses registros não são consultados.
- Webhooks, importação manual, agendada e reprocessamento usam a mesma validação. Revisão humana de duplicidade confere novamente a negociação atual no RD.
- Nome, vendedora, fonte/campanha, tipo de agendamento, telefone e email continuam usando o preenchimento de cada funil. Ausência de dado não gera informação inventada.
- A data de fechamento é a primeira origem da data da venda. Uma data isolada não admite leads.

## Leitura inteligente

- A carga inicial percorre todas as páginas de cada funil, na ordem configurada; rodada parcial não é conclusão.
- O cursor persistido permite retomar sem voltar ao início. Contatos guardados e o espelho do RD são reutilizados.
- Depois de uma passada completa sem erros, a próxima consulta usa updated_at, a partir do início da passada anterior, com 2 minutos de sobreposição. O início protege alterações feitas durante a carga.
- Mudanças nos funis, etapas, filtros, preenchimento ou deduplicação reiniciam a conferência da seleção. Alterar somente ativação/frequência não invalida a carga.
- Se o RD recusar o filtro incremental, a execução falha explicitamente; não faz silenciosamente uma releitura geral.
- Negociações inalteradas não geram novas vendas nem regravam perfis locais já editados.

## Validação

- 990 testes React/Worker aprovados, incluindo seleção sem funis, exclusão de leads, oito funis com etapas independentes, continuidade de páginas, cache, carga inicial e leitura de alterações.
- 205 testes do Dev Console aprovados, mais validação de estrutura e verificação de segredos.
- TypeScript e build devem passar antes da publicação. Deploy e passagem real pelos funis devem ser conferidos separadamente; testes locais não comprovam conclusão da carga de produção.

## Retomada operacional

A importação automática e os jobs integracoes-crm-continuacao/integracoes-rd-webhook-fila foram pausados durante a limpeza. Retomar somente depois de publicar e verificar esta correção. A seleção salva (15 funis, Ganhas) foi preservada. Reiniciar crm_importacao_progresso para a primeira carga limpa; não usar o marco da base excluída.
