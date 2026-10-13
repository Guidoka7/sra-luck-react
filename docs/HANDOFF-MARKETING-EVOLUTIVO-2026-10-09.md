# CONTINUIDADE ENTRE CHATS — SRA. LUCK / MARKETING / MAPA TERRITORIAL
**Registro do alinhamento de sexta-feira, 09/10/2026.** Prioridade: preservar TODO o evolutivo solicitado para continuar em um novo chat, preferencialmente a partir de segunda-feira. Este documento consolida decisões e ideias, não é uma transcrição literal da conversa. **Não iniciar novas funcionalidades automaticamente só por ler este arquivo.**

## 1. Visão do usuário — o que queremos construir
O módulo **Marketing → Mapeamento e Vendas** será uma central executiva de inteligência territorial, visualmente premium/cinematográfica, com a experiência de um Power BI próprio da Sra. Luck: mapa preciso do Brasil, ondas de calor por município, funil de leads e contratos, indicadores de origem/campanha e, na evolução, **gasto publicitário regional versus resultado real**.

A finalidade concreta é responder:
- **Onde estão chegando leads e novas clientes?** Onde os contratos foram fechados? Qual estado/cidade cresce?
- **O que vem do orgânico, pago, indicação, Instagram, Facebook, WhatsApp e outros canais?** Ao selecionar “Instagram”, por exemplo, o mapa, o gráfico e os resumos precisam mostrar apenas a seleção correspondente.
- **Onde a empresa está investindo no Meta sem gerar retorno?** Quais regiões/campanhas produzem leads, reuniões, vendas e receitas, e quais consomem orçamento sem conversão?
- **Onde há oportunidade de expansão ou de redistribuição do orçamento?** Apresentar projeções somente após validar histórico, critérios e cobertura dos dados.

A avaliação do usuário foi muito positiva sobre o mapa visual; **a evolução deve preservar sua identidade, precisão e sofisticação**, não voltar aos três cards genéricos anteriormente removidos.

## 2. Estrutura de produto planejada — camadas independentes
### Camada A — LEADS (A IMPLEMENTAR)
- Alternância clara entre **Leads** e **Contratos** ou seleção equivalente no próprio mapa. Nunca misturar lead captado com contrato fechado, nem calcular vendas a partir de simples cadastros.
- Mapa de calor por **cidade/UF informada pela pessoa no formulário** (idealmente código IBGE). Contabilizar leads conforme data de entrada.
- Funil relevante: Novo Lead → Tentando Contato (SDR responsável) → Reunião Agendada → Reunião Realizada/Não compareceu → Venda. Verificar nomenclatura/campos reais do RD Station.
- Filtros combináveis: ano/período, estado, cidade, **Fonte**, **Campanha**, orgânico/pago, canal (ex.: Instagram, Facebook, Google, WhatsApp, indicação), etapa de funil, SDR e responsável comercial quando houver.
- Fonte e Campanha preferencialmente capturadas **automaticamente** por UTM, parâmetros da landing page, referrer e integração do CRM. Campo manual apenas de apoio e ausências evidenciadas.
- Quando não há localização ou origem identificada, manter contadores de “sem cidade/UF”, “sem fonte/campanha”; não criar geolocalização nem atribuição fictícia.

### Camada B — CONTRATOS / VENDAS (EVOLUIR)
- Mostrar todos os contratos **já fechados em algum momento**, com filtro de situação atual: ativo, cancelado, suspenso, negativado, quitado e outras classes **apenas se existirem oficialmente** no banco. “Total fechado no ano” é diferente de “contratos ainda ativos”.
- **Ano do contrato = data COMPROVADA do fechamento/assinatura**. Em leads, o ano = data de criação/entrada do lead. Não substituir essas datas por `updated_at` nem data de cadastro do cliente.
- Manter filtro **Online / Presencial / Ambos** e gráfico circular interativo com as duas modalidades, contando uma venda por contrato ID único.
- Cada venda agregada deve incrementar a onda de calor no **centroide do município de residência informado/confirmado**, sem expor local exato da moradia.
- O usuário quer também filtrar os contratos por **origem** (ex.: Instagram) e obter mapa, números e relatório atualizados com a mesma regra.
- Mapear o vínculo lead → negócio no CRM → contrato no app → status de contrato, respeitando cancelamentos e eventuais múltiplos negócios. Auditoria de duplicidades é obrigatória.

### Camada C — META ADS / EFICIÊNCIA DE INVESTIMENTO (IDEIA-CHAVE NOVA)
- Integrar **Meta Ads Insights** (custos, campanhas, conjuntos/anúncios, períodos e as quebras geográficas realmente disponibilizadas pela API) e **CRM/RD Station** (lead, canal/origem, etapa do funil, venda). Pode haver outras fontes, porém definir o CRM como candidato inicial à fonte de leads e a integração Meta como fonte de custos; confirmar acessos e arquitetura antes de implementar.
- Permitir analisar por estado/região/período e, quando efetivamente disponível e conciliável, cidade: **investimento, leads, leads qualificados, reuniões, contratos, conversão, CPL, CAC, valor vendido e retorno/ROAS**.
- **Não dividir artificialmente custo de campanha entre cidades** quando a plataforma só oferecer dado de gasto em nível superior. Explicitar “gasto por região indisponível” ou metodologia de alocação, se aprovada.
- Atribuição exige chaves e janelas claras: `utm_source`, `utm_medium`, `utm_campaign`, IDs Meta/CRM, origem orgânica/paga, datas, regras de primeira/última interação quando autorizadas; diferenciar receita contratada de caixa efetivamente recebido.
- Indicadores de **gasto sem resultado** precisam de prazo mínimo de observação, critérios de conversão claros, métricas de qualidade e avisos quando não houver base suficiente.
- A visualização deve responder a cliques em canal (ex.: Instagram), cidade, estado, campanha, ano e modalidade, atualizando as camadas relevantes com coerência.
- Métricas de investimento publicitário **não estão implementadas nem conectadas**; esta é a visão proposta para a próxima etapa.

## 3. Coleta de cidade da cliente — decisão recomendada para discutir
O usuário propôs coletar localização pelo formulário de lead, primeiro login/cadastro no app, GPS do celular ou IP do primeiro acesso. **Preferência técnica para a arquitetura futura:** cadastro voluntário de **UF + município IBGE** no formulário e confirmação/atualização no primeiro acesso ao aplicativo. Para cadastros antigos, usar somente dados de endereço/cidade já existentes e comprovados no CRM/cadastro, com revisão explícita dos casos desconhecidos.
- **Não capturar GPS exato silenciosamente.** Localização precisa requer contexto, necessidade real e consentimento apropriado; é desproporcional se o produto só precisa identificar cidade. LGPD: finalidade declarada, minimização, controle de acesso, retenção e transparência.
- **IP é indicativo fraco** da cidade de residência: pode apontar provedor, VPN, local de viagem, proxy ou rota móvel. Não usar automaticamente como residência verdadeira. No máximo uma sugestão aproximada sujeita a confirmação e avaliação de privacidade.
- Ponto visual no mapa = **centro geográfico aproximado do município**, nunca posição da casa, GPS pessoal ou IP individual. Mostrar agregados por cidade/UF; proteger listas nominativas em relatório autorizado.
- **Primeiro login não precisa repetir pergunta** se localização já veio do CRM e foi validada; permitir corrigir município sem bloquear acesso indevidamente.

## 4. Experiência visual que deve continuar
- Mapa vetorial preciso do Brasil, cinza premium, com os 26 estados + DF, **siglas das UFs** e **ondas de calor cinematográficas clicáveis** próximas ao município, baseadas em contagens reais.
- Modo foco para expandir mapa com mais detalhes, mantendo interação, filtros e respeito a movimento reduzido.
- Clique em um estado abre painel animado **sobre o mapa**, com resumo de contratos, online/presencial e lista **de todos os municípios daquele estado**.
- Ordenar primeiro cidades com vendas (maiores volumes) e deixar as demais em seção expansível e pesquisável; cada cidade é clicável para resumo. Não chamar “zero vendas” enquanto dados não estiverem efetivamente carregados.
- Gráfico de pizza online × presencial ao lado, clicável; seletor de **ano de fechamento** centralizado na barra superior.
- Link discreto **“Relatório de clientes”** no canto: abre visão detalhada com os mesmos filtros, sem exibir listas de clientes sobre o mapa; exportação apenas para usuário autorizado.
- Visual Apple/executivo: animações suaves e deliberadas com **Framer Motion/Motion**, ótima responsividade. Higgsfield pode ajudar em elementos decorativos, **não** na geometria do mapa (precisão vetorial indispensável).

## 5. O que já está no código versus o que ainda não está
**Repositório:** `Guidoka7/sra-luck-react`. **Branch de trabalho:** `feat/marketing-annual-forecast-ceo`. **PR #129** foi criado para Preview/homologação, sem autorização para merge na produção.

**Já documentado/implementado na branch (verificar HEAD antes de afirmar estado mais novo):**
- Área Marketing com páginas independentes **Previsão Anual** (`/admin/marketing`) e **Mapeamento e Vendas** (`/admin/marketing/mapeamento-vendas`).
- Mapa de geometrias reais e catálogo local de **5.571 municípios, incluindo Boa Esperança do Norte/MT**.
- Seleção por UF, modal com cidades, pesquisa, agrupamento, filtros online/presencial/ambos, seleção do ano de fechamento, gráfico circular, relatório e camada de ondas preparada.
- Modo foco adicionado à interface e base sintética **de 162 clientes (6 por UF)**, utilizável em modo **DEMONSTRAÇÃO**, segundo `docs/MARKETING-MAPA-VENDAS.md` e componentes `marketing-demo-data.ts`, `marketing-demo-clients.json`.
- A demonstração **NÃO foi gravada no Supabase ou CRM**: existe no frontend isolado, com acesso de Clientes & Contratos em `/admin/clientes?demo=1` em desenvolvimento/Preview. Não confundir com 162 clientes reais ou estatísticas empresariais. A solicitação foi de pelo menos 100 clientes fictícias para exercitar vários cenários, inclusive contexto geral, e a base atual atende ao volume, mas seu escopo não equivale à integração com todo o back-end financeiro.
- Endpoint protegido `GET /api/admin/marketing/vendas-mapa?ano=...` e relatório `/api/admin/marketing/vendas-relatorio?ano=...`, **ainda retornando `aguardando_integracao` no modo real**, pois não há classificação/auditoria oficial concluída.
- Em 09/10 foi observada uma execução de CI bem-sucedida no SHA `99412e4dbfa5` (verificar se ainda é a HEAD antes da próxima alteração); PR/Preview/QA visual devem ser checados separadamente. **Não declarar funcionalidades finais por CI apenas.**

**Ainda pendente:**
- Alimentação **real** do mapa de contratos com CRM + cadastros, localização IBGE, modalidade, data de fechamento, deduplicação e classificação ativa/cancelada. Relação de vendas/contratos antigos também necessita reconciliação e preenchimento consciente de localização ausente.
- Implementação da **camada de leads** por formulário, cidade/UF e filtros de origem.
- Integração **Meta Ads** e correlação do **gasto geográfico x resultados**.
- Validação autenticada de ponta a ponta (mapa/modais/foco/demo), segurança e correspondência entre relatórios, banco e BI. O Preview Vercel frequentemente teve limite de criação manual 402 por quota diária; nunca afirmar publicação de HEAD sem verificar SHA READY.
- Definir se a demo será expandida a outros módulos do sistema. Nunca fazer a base fictícia contaminar clientes reais, financeiro, cobranças, notificações, integrações ou automações.

## 6. Plano de prioridades para segunda-feira (NÃO EXECUTAR POR CONTA PRÓPRIA)
1. **Auditar estado atual**: ler `AGENTS.md`, `docs/COPILOT-CONTEXTO-MARKETING.md`, `docs/MARKETING-MAPA-VENDAS.md`, este documento; conferir branch, último SHA, PR, CI, Preview e modo demonstração (162 registros), sem alterar produção.
2. **Planejar modelo de dados de LEADS e CONTRATOS**, IDs, etapas, estados, fontes, data de captação × data de fechamento, classificação de origem/campanha, localização municipal IBGE e lacunas. Escolher explicitamente a fonte de verdade por indicador e as regras de atribuição.
3. **Definir entrada/atualização da cidade** no formulário de leads e no primeiro login do app, com UX simples, privacidade, revisão de cadastros antigos; nada de GPS/IP automático sem avaliação e autorização.
4. **Desenhar filtro Leads / Contratos**, mantendo mapa e origem por canal; auditar a cardinalidade de negócios e contratos para evitar dupla contagem.
5. **Planejar conexão CRM/RD Station** primeiro para volumes por município e origem, só depois **Meta Ads Insights** para gasto e resultado por campanha/região conforme breakdown realmente acessível.
6. **Propor painel de eficiência**: crescimento territorial, vendas por UF/cidade, taxa de conversão, gastos por origem/região, CPL/CAC e alertas de investimento sem retorno — sem números inventados e com data lineage.
7. Submeter critérios e segurança ao usuário antes de executar integrações ou mudanças no banco. Publicar somente Preview quando autorizado e ambiente adequado estiver disponível.

## 7. Restrições permanentes
- **Não promover para produção, fazer merge, rodar migrations em PROD, inserir clientes fictícias no banco real nem mexer na cobrança.**
- Segredos locais (`.dev.vars`, `.env.local`) ficam na máquina e no gitignore; preservar, não ler em voz alta ou pedir novamente quando já existem. Nunca versionar `SUPABASE_SERVICE_ROLE_KEY` ou `CLIENTE_SESSION_SECRET`.
- Diferenciar sempre **dados sintéticos**, **dados reais validados**, **dados ausentes** e **estimativas**. Não mostrar números fictícios como indicadores oficiais.
- Logs, relatórios e geolocalização obedecem às permissões administrativas e à LGPD; em telas agregadas, não expor domicílio, localização exata, CPF ou dado pessoal.
- Não afirmar “pronto” sem prova no ambiente correto. Preservar arquitetura original da Sra. Luck; a evolução de Marketing não pode prejudicar financeiro, clientes, Agenda ou Console.

## 8. Frase para iniciar o próximo chat
> **Quero continuar o projeto Sra. Luck exatamente de onde paramos na sexta-feira. Leia o arquivo `docs/HANDOFF-MARKETING-EVOLUTIVO-2026-10-09.md` no repositório `Guidoka7/sra-luck-react`, branch `feat/marketing-annual-forecast-ceo`, junto de `docs/COPILOT-CONTEXTO-MARKETING.md` e `docs/MARKETING-MAPA-VENDAS.md`. A prioridade é evoluir o mapa para leads, origem/campanha, coleta de cidade e eficiência de investimento Meta x CRM. Não mexa na produção e não execute nada sem verificar o estado atual.**

Este documento é o *handoff* estruturado. A interface de ChatGPT não garante que a nova conversa mostre literalmente todo o histórico antigo; o arquivo de repositório preserva as decisões para uso futuro.


## 9. Continuação solicitada: da aba Clientes ao Financeiro fictício (mesma carteira)
Após a retomada, o usuário esclareceu que a demonstração precisa começar **na aba Clientes**, seguindo até o **financeiro fictício de cada cliente**; deseja remover os registros de teste depois. Em resposta, a branch passou a conter uma evolução **isolada, sem gravar registros no banco**:
- Acessos visíveis apenas em DEV/Preview, nas telas operacionais de Clientes e Financeiro, para abrir a demonstração de 162 clientes.
- Ficha individual no catálogo com contrato, status, modalidade, município, resumo financeiro e link direto ao extrato demonstrativo.
- Financeiro de demonstração por cliente com todas as parcelas, seus vencimentos, status, totais exatos em centavos, baixa/estorno *fictícios* persistidos apenas no localStorage do navegador, e comando para limpar simulações financeiras.
- O mapa, o cadastro e o financeiro utilizam a **mesma fonte estática de 162 fichas** em `src/features/marketing/marketing-demo-clients.json`. Nenhum cadastro real, CRM, Supabase, boleto, cobrança ou Conta Azul foi alterado.
- A ação de limpar simulações remove apenas alterações locais, **não apaga a fonte estática do repositório**. A remoção definitiva da demonstração deverá ser feita em código mediante autorização. Se a intenção futura for testar os fluxos operacionais reais (e não apenas telas de demonstração), primeiro configurar e validar uma base DEV operacional completamente isolada, com plano de limpeza por lote; nunca inserir fake data no PROD.
- Referências: `src/features/marketing/marketing-demo-finance.ts`, `marketing-demo-finance.test.ts`, `DemoClientsCatalog.tsx`, `DemoOperationsView.tsx`. Esta é uma **entrega de código em homologação**, não uma entrega validada; conferir CI, SHA, Preview e testes autenticados antes de marcar concluído.


## 10. Snapshot atualizado para retomada em novo chat — sábado, 10/10/2026

### Por que este registro foi reforçado
O usuário informou que **as mensagens antigas desapareceram da interface do ChatGPT** e pediu para preservar *todo o planejamento*, sobretudo o evolutivo territorial, para abrir uma nova conversa. O histórico visual do aplicativo não pode ser restaurado por este documento; este handoff versionado é o ponto confiável de continuidade. Não presumir que um chat novo importe automaticamente todo o histórico da interface.

### Último estado efetivamente consultado em GitHub/Vercel
- Repositório `Guidoka7/sra-luck-react`; branch `feat/marketing-annual-forecast-ceo`.
- **HEAD observado:** `2cc1614644673b4749264e4dfaaca018593c3a3f` — validação GitHub Actions **concluída com sucesso** para esse SHA.
- PR **#129** permanece **OPEN, DRAFT, não mesclado**, destino `main`; nenhuma promoção à produção foi autorizada.
- **Último deploy Preview READY encontrado** na consulta: `5fddb687d093`, URL `https://sra-luck-react-bsfwsnhzp-juntoapp.vercel.app`. **É anterior ao HEAD `2cc1614`** e não prova publicação dos commits finais. Nunca declarar que o último refinamento está no Preview sem verificar novo deploy correspondente.
- Há melhorias recentes adicionais na mesma branch para **Previsão Anual** (calendários e proporções iOS) e mapa; preservar ambas, sem regressão.
- Verificação **não equivale** a QA visual/autenticado end-to-end. Confirmar portal, API, modo DEMO, relatórios e modais no Preview antes de marcar funcionalidades concluídas.

### Mudança visual posterior ao primeiro mapa
- O mapa também possui **coroplético estadual contínuo**: estados sem movimento permanecem cinza, estados com maior concentração passam por escala progressiva de **laranja-claro → laranja → vermelho**, relativa ao maior estado no mesmo ano/modalidade.
- Arquivo `src/features/marketing/marketing-state-heat.ts` agrega vendas por UF a partir dos municípios e fixa o pico no recorte nacional; **selecionar uma UF não altera artificialmente a escala nacional**.
- O refinamento recente removeu hotspots intermitentes/piscantes em favor de calor estadual contínuo; o desejo antigo de ondas por **cidade** continua como requisito de evolução, mas não sobrescrever o design atual sem aprovação. Se forem reintroduzidas ondas municipais, integrá-las com parcimônia, sem piscadas incômodas ou localização residencial.
- Comparação online/presencial, modal estadual com cidades, ano de **fechamento comprovado**, relatório de clientes e **modo foco** devem permanecer funcionando.

### Base fictícia verificada e limites
- **162 clientes sintéticas** na fonte `src/features/marketing/marketing-demo-clients.json`, exatamente **6 por cada uma das 27 UFs**; tipos online/presencial, diferentes anos, status e situações financeiras fictícias.
- Mesmo conjunto é usado por `marketing-demo-data.ts`, `DemoClientsCatalog.tsx`, `DemoOperationsView.tsx` e `marketing-demo-finance.ts`. Em ambiente DEV/Preview, modo DEMO em `/admin/marketing/mapeamento-vendas?demo=1`, `/admin/clientes?demo=1` e `/admin/financeiro?demo=1` (além das demais telas simuladas onde disponíveis).
- A simulação financeira guarda apenas alterações fictícias no **localStorage**; não efetua baixa bancária real, importação, escrita em Supabase, CRM, Conta Azul, notificações ou cobranças.
- **Não existe cadastro fictício no banco de produção.** A demonstração local integrada visualmente **não é prova** de operações reais ponta a ponta.
- Testes devem cobrir dados sintéticos, resumos financeiros calculados em centavos e filtros de ano, estado, cidade, status e modalidade. Qualquer limpeza deve preservar o banco real. Quando o usuário autorizar remoção, excluir os dados estáticos por commit/PR; limpar o localStorage só restaura simulações, **não remove as 162 fichas**.

### Visão estratégica do usuário — preservar integralmente
1. **Leads e contratos históricos** são universos distintos que alimentam visualizações territoriais coerentes: leads por data de entrada; contratos por data comprovada de fechamento, inclusive atualmente ativos, cancelados e demais status oficiais.
2. **Fonte e Campanha** automáticas no formulário/CRM, filtros dinâmicos orgânico/pago e Instagram/Meta/Google/indicação, aplicados a mapa, gráficos, relatórios, cidade e UF.
3. **Cidade/UF** declaradas pela cliente no formulário e eventualmente confirmadas no primeiro login, com cadastro histórico reconciliado; não usar GPS exato ou IP como residência automaticamente. Usar centroide IBGE municipal na visualização, LGPD e minimização.
4. **Investimento Meta versus retorno** por região/campanha: encontrar onde há gastos sem leads qualificados/contratos e onde a empresa cresce, para decidir redistribuição de orçamento e expansão. Separar dado de gasto Meta Ads de dado de lead RD Station/CRM e contratos Sra. Luck; verificar quais breakdowns geográficos são realmente fornecidos, sem imputar gasto por cidade por suposição.
5. **Métricas desejadas**: volume e crescimento de leads/contratos por município/UF, fonte, campanha, modalidade, status, reuniões, conversões, valor contratado versus recebido, CPL, CAC e ROI/ROAS quando definição da atribuição e custo estiver validada; dados ausentes devem permanecer evidenciados.
6. **Estética**: Apple/executiva cinematográfica, mapa preciso e foco visual central, poucos cards, interações realmente funcionais, sem sobrecarga e sem perder originalidade do Sra. Luck.
7. **Sequência de trabalho**: retomar na segunda-feira com auditoria de branch, ambientes e dados; decidir modelo de CRM + coleta de localização, depois implementar leads, fonte/campanha e Meta Ads de forma gradual. **Não iniciar integração nova sem pedido específico**.

### Mensagem de entrada recomendada para o próximo chat
> Continue exatamente o projeto Sra. Luck Marketing da sexta-feira. Leia no GitHub `Guidoka7/sra-luck-react`, branch `feat/marketing-annual-forecast-ceo`, o arquivo `docs/HANDOFF-MARKETING-EVOLUTIVO-2026-10-09.md`. Preserve o mapa de calor, modo foco, 162 clientes fictícias em DEV e o planejamento Leads × Contratos × Meta Ads por região. Primeiro audite o estado atual/PR/Preview; não altere produção. Vamos definir a próxima etapa de integração de cidade/UF, origem/campanha e conversão regional.

