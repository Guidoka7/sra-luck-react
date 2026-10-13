# Integração RD → tipo de agendamento (QA e critérios)
Data: 13/10/2026

## Alteração aplicada no importador — sem reprocessar produção
- O RD Station usa o campo personalizado de negociação `tipo-de-agendamento-presencial-ou-online`. A normalização antes buscava "tipo venda", "modalidade" ou "tipo contrato", não a chave efetiva.
- `normalizarDealRd` agora lê **primeiro** o campo exato e converte somente valores inequívocos de "Online" e "Presencial" para `online` / `presencial`. Não infere modalidade por telefone, DDD, campanha, unidade ou nome.
- O catálogo de sugestão de mapeamentos por funil passa a incluir esse campo. A escolha explícita do operador pelo Console continua prevalecendo sobre a sugestão automática.
- A importação já suporta completar `novas_vendas.tipo_venda` por `aplicarMapeamento` e preserva campos locais alterados pela equipe por meio de `patchLocal`; **a edição manual não deve ser sobrescrita**.
- Testes unitários cobrem Online, Presencial, formatos aceitos, ambiguidade, campo ausente/nulo e compatibilidade com campo antigo.

## Bloqueio de propagação ao cadastro da cliente
O endpoint atual `POST /api/admin/novas-vendas/:id/cadastrar` não transfere `tipo_venda` para a cliente. A main ainda não versionou as colunas `clientes.modalidade_venda`, `uf_origem`, `cidade_origem` e `municipio_ibge` presentes em determinado ambiente. A migração de schema, a adição dos tipos e a cópia segura da modalidade exigem PR próprio antes de alterar a operação.

## Aceite ainda pendente
1. Confirmar a configuração exata `tipo_venda=auto` ou `deal:tipo-de-agendamento-presencial-ou-online` em cada funil aplicável.
2. Após deploy autorizado, executar reimportação incremental com conta de QA, confirmar o valor gravado na nova venda e preservar edição manual existente.
3. Versionar migração e homologar cópia ao cadastro da cliente, inclusive campo faltante e opção de editar apenas pelo perfil.
4. Implementar endpoints agregados `/api/admin/marketing/*` com fonte e período corretos, cidade/UF/IBGE verificados, antes de marcar mapa de calor como funcional.
5. Planejar backfill de linhas históricas em transação auditada com prévia, contagem, rollback e autorização; não reprocessar produção por abrir o drawer.

Nenhum segredo, payload de cliente ou contagem comercial da produção deve entrar neste arquivo (repositório público).
