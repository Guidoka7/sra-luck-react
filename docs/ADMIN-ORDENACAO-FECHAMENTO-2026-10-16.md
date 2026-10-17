# Admin → Clientes: ordem por fechamento CRM (16/10/2026)

**Regra:** por padrão, as listagens do Admin priorizam a Data de fechamento original da negociação no RD Station (campo `rd_snapshot.closed_at`), do mais antigo ao mais recente. As linhas sem fechamento RD comprovado aparecem no final e exibem "Não informada". Não usar `novas_vendas.created_at`, `updated_at`, sincronização ou `data_venda` como substitutos.

## Implementação
- `worker/admin-novas-vendas.ts`: ordenação no banco **antes** de `range`, inclusive para a lista de milhares de vendas em Aguardando cadastro; desempate estável por `id`. Mantidas as opções por nome e criação.
- `worker/ordenacao-novas-vendas.ts`: mapa de campos permitido, evitando nome de coluna arbitrário na requisição.
- `worker/admin-api.ts`: retorna a data de fechamento de vendas vinculadas a um perfil, sem escrever registros e sem nova consulta ao RD.
- `src/app/admin/(painel)/clientes/page.tsx`: padrão "Fechamento: antigos primeiro", opção de inverter, coluna/indicador de fechamento; preservação de busca, filtros e modo lista/grade. O filtro "Período" existente continua baseado na data de cadastro/criação, sem alterar sua semântica.
- Sem SQL de atualização, sem migração, sem importação, sem mudanças nos dados do CRM/Sra. Luck.

## Evidências de leitura prévia (sem dados pessoais)
- 3.140 vendas aguardando cadastro consultadas em 16/10; 3.139 com `closed_at` preservado no snapshot do RD.
- Uma linha não tem `closed_at`, enquanto outra tem uma data `data_venda` que difere do fechamento no RD. Por isso usar a data de venda local teria apresentado ordem incorreta.
- No instante dessa consulta, **não havia perfis ativos aguardando geração de financeiro**, de modo que a listagem Aguardando cadastro corresponde somente às vendas RD e a ordenação paginada é global nesse momento. Perfis que eventualmente entrarem nessa fase aparecem só na primeira página; para intercalá-los globalmente nas páginas futuras será necessário um endpoint de paginação unificada.
- Verificação da sintaxe de ordenação em campo JSON segue a documentação PostgREST; testes de API real e build permanecem obrigatórios.

## Aceite
1. Validar TypeScript, testes `worker/ordenacao-novas-vendas.test.ts`, build e CI.
2. Verificar página 1, página 2 e última página: `closed_at` ascendente, empate por ID; linha sem fechamento ao final.
3. Verificar busca, período, nome A-Z/Z-A, ordem inversa, acesso autenticado e responsividade.
4. Nenhuma alteração de registros, cursores de importação, conexão OAuth ou do RD.
5. Só declarar publicação após deployment READY e teste autenticado da tela.
