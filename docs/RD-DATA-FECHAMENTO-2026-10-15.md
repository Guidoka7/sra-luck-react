# Importação por Data de fechamento preenchida

Regra solicitada em 15/10/2026: nos funis selecionados, importar toda negociação cujo campo nativo `closed_at` esteja preenchido, independentemente do status, etapa ou filtros adicionais. Não usar previsão de fechamento, criação nem fallback de data da venda como critério.

Nova opção de configuração `status=data_fechamento`. A consulta paginada lê os funis completos e a validação compartilhada confere a presença de `closed_at`. O RD permanece somente leitura. IDs externos, deduplicação, parcelas, clientes existentes e avanço administrativo conservam os fluxos existentes. Novas vendas entram em Aguardando cadastro.

A busca de faltantes exclui os IDs já importados diretamente no RD (`-id:(...)`). Usa apenas o ID e a data de criação já guardada localmente, sem reler a negociação para descobri-la. Divide o filtro em janelas de criação disjuntas para limitar cada URL a 100 IDs; nunca divide a lista de exclusão em consultas independentes que voltariam a incluir o outro lote. ID legado sem data fica excluído em todas as janelas; limites que impedem uma exclusão segura geram erro explícito, sem fallback que retire a exclusão.

Os segmentos e a página ficam congelados no cursor durante uma passagem, para que as novas gravações não alterem a paginação. Uma seleção nova busca lacunas históricas com exclusões; não reinicia a importação dos registros conhecidos. O índice local também descarta IDs conhecidos antes de normalizar, buscar cache/contato, atualizar snapshot ou gravar histórico da cliente, protegendo contra resposta inesperada do RD e concorrência. A busca ampliada das outras negociações do contato não roda neste modo, evitando reler negociações antigas. Origem/campanha usam a própria negociação e o espelho local.

O modo é de preenchimento de faltantes: alterações em registros já importados continuam pelo fluxo de webhook/reprocessamento existente, sem reprocessar a cliente nesta busca. Execução parcial permanece parcial até terminar todos os segmentos.

Referência dos operadores: https://developers.rdstation.com/reference/crm-v2-rdql-filtering e https://developers.rdstation.com/reference/crm-v2-list-deals. O operador e os filtros estão documentados; a consulta autenticada real desta nova combinação ainda precisa de QA.

## Verificação de código

12 casos passaram no Node 24 com remoção nativa dos tipos TS, executando as funções reais de configuração, seleção e importação com banco em memória e bloqueio de rede. Cobertura: campo preenchido/vazio, status/etapa/funil, exclusões, 250 IDs em janelas sem lacunas/sobreposição, IDs sem data, falhas explícitas, retomada do cursor e duas importações seguidas preservando byte a byte a venda existente, sem consulta de contato/origem e sem novos itens por cliente. Não equivale à suíte completa Vitest/TypeScript/build ou à homologação em produção.

## Aplicação

Publicação autorizada pelo responsável em 15/10/2026. O diff foi incorporado sobre a main `106dac7038b7a1a8552190604a05ba58fd6f6e29`, preservando as correções posteriores de importação incremental, modalidades, travas e cursores. Os 12 testes foram repetidos sobre essa versão consolidada.

Após CI e Preview autenticado: salvar a configuração pelo endpoint administrativo existente com a versão vigente, mantendo os funis e mapeamentos e escolhendo Data de fechamento preenchida; iniciar Importar agora. Não alterar cursor nem inventar conclusão via SQL. Acompanhar todas as páginas até finalizar e reconciliar IDs do RD por funil. Ainda não foi executada nova importação de produção.

Rollback: restaurar o critério de seleção anterior pelo mesmo endpoint. Nenhuma venda existente é apagada. A eventual revisão de novas vendas importadas deve usar o histórico e não exclusão em massa.
