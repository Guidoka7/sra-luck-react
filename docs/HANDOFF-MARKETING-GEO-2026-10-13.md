# Continuidade Marketing — contrato geográfico real
Data: 13/10/2026

## Escopo técnico (branch baseada no PR #166)
- Migration **141** versão idempotente das colunas de `clientes`: UF, cidade, município IBGE e modalidade. Produção já tem as colunas; o patch não faz backfill, não concede acesso RLS e não duplica tabelas.
- O cadastro de cliente criado de `novas_vendas` passa a copiar a modalidade **somente da cópia operacional `tipo_venda` já normalizada**. Não aceita substituí-la silenciosamente no payload de registro do CRM. Modalidade ausente/ambígua continua `null`.
- O Perfil da Cliente permite editar cidade, UF, IBGE e modalidade, com persistência em `PATCH /api/admin/clientes/:id` sob `CLIENTES_EDITAR`; o hook só envia campos alterados, protegendo edições existentes.
- `GET /api/admin/clientes` passa a devolver esses dados aos clientes cadastrados, sem novo endpoint de mutação de listagem.
- `GET /api/admin/marketing/vendas-mapa?ano=YYYY` exige **negociação ganha no RD com `cliente_id` efetivamente vinculado a cliente**, além de valor da carta positivo e cidade/UF declaradas. Devolve apenas agregação por localidade e cobertura, **sem coordenadas inventadas**. Cadastro de carta sem negócio RD ganho não conta como venda.
- `GET /api/admin/marketing/vendas-relatorio?ano=YYYY` agrega negociações ganhas distintas por origem/campanha/modalidade com base em `novas_vendas`, sem campos pessoais. Ganho no RD não é receita recebida e `clientes_cadastradas_com_carta` não é sinônimo de contratos assinados.
- Rotas são **GET autenticado e somente leitura**, requerem `relatorios.visualizar`; não exportam CPF, nome ou telefone. Paginação de 1000 itens com teto de 100 páginas e erro explícito se não conseguir ler todos. Sem limite silencioso e sem webhook disparado.
- `/api/admin/marketing/anual` e `/api/admin/marketing-acesso/config` continuam sem contrato real nesse PR; a homologação completa depende de fechar essas integrações separadamente.

## QA e rollback
- Testes `worker/admin-marketing-ecosystem.test.ts` verificam validade de inputs, agregações e ausência de dados pessoais.
- Tests de TypeScript e Vite via Actions são necessários antes de aprovar. O teste isolado não substitui E2E autenticado nem verificação de coordenadas IBGE.
- Para criar/reconstruir o mapa em ambiente novo, aplicar migration 141 antes do deploy da API. Em produção, **não executar novamente migration sem verificar estado de schema**.
- Sem importação forçada, edição de clientes, dados fictícios ou autorização OAuth automática. Produção não deve sofrer mutação neste PR.
- A branch é **dependente do PR #166**, cujo importador normaliza o campo RD; mergear #166 primeiro e este PR em seguida, após validações.

## Operação de configuração RD concluída (separada deste PR)
- Em 13/10/2026, os **oito funis que ignoravam modalidade foram alterados**, na configuração de importação do Supabase de produção, para `deal:tipo-de-agendamento-presencial-ou-online`. O nono já possuía esse mapeamento.
- Alteração **atômica com precondição da versão 33**, atualização para a versão **34**, somente da chave `mapeamento.tipo_venda` por funil. Releitura independente verificou **9/9 explícitos, 0/9 ignorando** e existência de entrada auditada `configurou_modalidade_rd_funis`. Demais filtros, etapas, orçamentos e configurações permaneceram idênticos.
- Antes/depois, as vendas persistidas permaneciam com **0 `tipo_venda` preenchidos entre 1.123 vendas**. **Não executamos reimportação/backfill**. O banco real não foi usado para criar ou alterar clientes QA.
- Os valores históricos existem no payload bruto de uma parte das vendas, mas **o preenchimento retrospectivo exige plano de migração com preview, consentimento e rollback separado**; não é objeto deste PR.
- A configuração isolada não comprova que a sincronização futura já alcançou Clientes/Marketing: os handlers que transferem a modalidade e os endpoints agregados continuam nesta branch, sem merge nem deploy.

## QA integrado em fixtures artificiais
- `worker/qa-rd-cliente-marketing.test.ts`: simula o caminho completo `deal RD (campo literal) → normalizarDealRd → aplicarMapeamento → modalidadeComprovada → validarGeografiaDoPerfil → agruparLocalizacao`, com Online, Presencial, ausente, local desconhecido e negócio duplicado/ganho.
- Esse teste é automatizado e sem banco: **não substitui** um E2E com duas contas/permissões reais, registro isolado, versão implantada da API e leitura autenticada do Marketing.
- Após os dois PRs implantados num ambiente QA e migration 141 aplicada, testar 1 negociação controlada de cada modalidade e confrontar três evidências: `novas_vendas.tipo_venda`, `clientes.modalidade_venda`, e `marketing/vendas-mapa`. Não usar CPF real nem executar importação em massa.

## Integridade: vínculo obrigatório antes de aquecer o mapa
Consulta agregada de 13/10/2026 identificou 1.123 vendas, **494** com `rd_status=won`, **1** venda vinculada a cliente e **zero** negociações ganhas vinculadas. Por isso o endpoint `vendas-mapa` agora cruza o vínculo `novas_vendas.cliente_id` antes de agregar clientes; até a vinculação ser feita, responde `pontos:[]` e `status:sem_vinculo_rd_cliente`, **não desenha falso calor**.
O relatório `vendas-relatorio` continua agregando negócios ganhos separadamente; não o confundir com a geografia da cliente e não multiplicar clientes com múltiplos negócios.
Teste `worker/admin-marketing-vinculo.test.ts` cobre ausência de vínculo, duplicidade de negócios ligados à mesma cliente e referência quebrada. O vínculo nunca é inventado nem atualizado automaticamente.
