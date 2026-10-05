# Power BI: primeira etapa de reprodução do PBIX

Referência: `DashBoard Clínica Luck.pbix`, fornecido pelo responsável. Os dados operacionais devem vir das integrações atuais do BI. A estrutura visual usa os componentes e tokens existentes do aplicativo.

## Implementado

- Navegação nas seis páginas visíveis: Dashboard, Comercial, Financeiro, Marketing v2, Agenda e Produtividade; dois detalhamentos relevantes preservados no catálogo.
- Catálogo de visuais e campos extraído do relatório, sem dados de linhas, credenciais ou Power Query.
- Análises anteriores preservadas e acessíveis por `?area=geral`.
- Consulta protegida a `/api/admin/bi/records`, exclusivamente sobre `bi_records` da fonte ativa; exige sessão e permissão RELATORIOS_VISUALIZAR.
- Filtros de registros por período e referência temporal, calendário, funil, etapa, origem, campanha, responsável, situação e pesquisa; paginação por identificador, detalhamento e CSV de todas as páginas filtradas.
- Ordenação limitada à página atual, explicitamente indicada na interface. CSV protege texto contra execução de fórmulas.
- Visões salvas neste navegador, modo foco, temas claro/escuro e diálogos com controle de foco.

## Ainda necessário para equivalência funcional

Os cartões, gráficos e tabelas analíticas estão explicitamente indisponíveis. Nenhuma das 315 medidas DAX foi portada nesta etapa. Os filtros implementados atuam sobre registros do CRM, não sobre indicadores ainda inexistentes. Conectar as fontes não ativa automaticamente os cálculos.

O original também depende de fontes financeiras, investimento publicitário e dados de atendimento. É necessário mapear suas tabelas e relacionamentos, portar medidas, parâmetros, filtros cruzados e interações, e comparar os resultados com o relatório original.

Exemplo de regra importante: a medida de leads do original conta negociações distintas (`bronze_deals[deal_id]`), não contatos. Vendas usam a data de fechamento e negócios ganhos; oportunidades usam comparecimento e data da reunião. Não substituir essas regras por contagens aproximadas.

A consulta realizada em 05/10/2026 encontrou o projeto principal saudável, porém sem fontes, execuções ou registros BI, e o projeto Console inativo. Nenhuma integração ou configuração de produção foi alterada. Não usar clientes, vendas ou parcelas operacionais como fallback.

## Validação e revisão

Os 16 testes direcionados passaram: contrato de URL/CSV, filtros, paginação sem perdas, timezone de São Paulo, validação de entradas, erros e autorização. Interface conferida em sandbox isolado, sem dados de produção. O fixture `qa/bi` sinaliza essa condição e não é usado pelo build do produto.

Esta entrega foi adaptada para a develop a pedido do responsável, a partir da árvore e21c893daf7ffe3f81d57e4e33f612c8c543b178 (commit fa9b8f00bedc36b0919410bf9925fda0d6953724). Inclui rota, menu e contrato de leitura do BI ausentes nessa branch, preservando suas correções de segurança. As migrations existentes do módulo foram versionadas; não foram aplicadas ao banco. O coletor permanece exclusivo do Console e indisponível neste runtime. Não representa o clone completo nem publicação em produção.
