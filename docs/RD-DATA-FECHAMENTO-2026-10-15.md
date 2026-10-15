# Importação por Data de fechamento preenchida

Regra solicitada em 15/10/2026: nos funis selecionados, importar toda negociação cujo campo nativo `closed_at` esteja preenchido, independentemente do status, etapa ou filtros adicionais. Não usar previsão de fechamento, criação nem fallback de data da venda como critério.

Nova opção de configuração `status=data_fechamento`. A consulta paginada lê os funis completos e a validação compartilhada confere a presença de `closed_at`. O RD permanece somente leitura. IDs externos, deduplicação, parcelas, clientes existentes e avanço administrativo conservam os fluxos existentes. Novas vendas entram em Aguardando cadastro.

A assinatura do cursor separa este modo de consultas anteriores com RDQL amplo. Uma nova seleção começa uma passagem completa, sem apagar registros já importados.

## Aplicação

Esta alteração é preparada contra `develop`, conforme AGENTS.md. Não aplicar os arquivos completos de develop sobre main: a produção tem correções posteriores de importação incremental, modalidades e cursores. Portar o diff desta alteração para a versão consolidada antes do rollout.

Após CI e Preview autenticado: salvar a configuração pelo endpoint administrativo existente com a versão vigente, mantendo os funis e mapeamentos e escolhendo Data de fechamento preenchida; iniciar Importar agora. Não alterar cursor nem inventar conclusão via SQL. Acompanhar todas as páginas até finalizar e reconciliar IDs do RD por funil. Ainda não foi executada nova importação de produção.

Rollback: restaurar o critério de seleção anterior pelo mesmo endpoint. Nenhuma venda existente é apagada. A eventual revisão de novas vendas importadas deve usar o histórico e não exclusão em massa.
