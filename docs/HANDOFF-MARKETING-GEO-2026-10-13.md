# Continuidade Marketing — contrato geográfico real
Data: 13/10/2026

## Escopo técnico (branch baseada no PR #166)
- Migration **141** versão idempotente das colunas de `clientes`: UF, cidade, município IBGE e modalidade. Produção já tem as colunas; o patch não faz backfill, não concede acesso RLS e não duplica tabelas.
- O cadastro de cliente criado de `novas_vendas` passa a copiar a modalidade **somente da cópia operacional `tipo_venda` já normalizada**. Não aceita substituí-la silenciosamente no payload de registro do CRM. Modalidade ausente/ambígua continua `null`.
- O Perfil da Cliente permite editar cidade, UF, IBGE e modalidade, com persistência em `PATCH /api/admin/clientes/:id` sob `CLIENTES_EDITAR`; o hook só envia campos alterados, protegendo edições existentes.
- `GET /api/admin/clientes` passa a devolver esses dados aos clientes cadastrados, sem novo endpoint de mutação de listagem.
- `GET /api/admin/marketing/vendas-mapa?ano=YYYY` faz agregação segura das clientes com valor de carta positivo e cidade/UF declaradas, classifica modalidade e devolve apenas contagens por localidade e cobertura, **sem coordenadas inventadas**.
- `GET /api/admin/marketing/vendas-relatorio?ano=YYYY` agrega negociações ganhas distintas por origem/campanha/modalidade com base em `novas_vendas`, sem campos pessoais. Ganho no RD não é receita recebida e `clientes_cadastradas_com_carta` não é sinônimo de contratos assinados.
- Rotas são **GET autenticado e somente leitura**, requerem `relatorios.visualizar`; não exportam CPF, nome ou telefone. Paginação de 1000 itens com teto de 100 páginas e erro explícito se não conseguir ler todos. Sem limite silencioso e sem webhook disparado.
- `/api/admin/marketing/anual` e `/api/admin/marketing-acesso/config` continuam sem contrato real nesse PR; a homologação completa depende de fechar essas integrações separadamente.

## QA e rollback
- Testes `worker/admin-marketing-ecosystem.test.ts` verificam validade de inputs, agregações e ausência de dados pessoais.
- Tests de TypeScript e Vite via Actions são necessários antes de aprovar. O teste isolado não substitui E2E autenticado nem verificação de coordenadas IBGE.
- Para criar/reconstruir o mapa em ambiente novo, aplicar migration 141 antes do deploy da API. Em produção, **não executar novamente migration sem verificar estado de schema**.
- Sem importação forçada, edição de clientes, dados fictícios ou autorização OAuth automática. Produção não deve sofrer mutação neste PR.
- A branch é **dependente do PR #166**, cujo importador normaliza o campo RD; mergear #166 primeiro e este PR em seguida, após validações.
