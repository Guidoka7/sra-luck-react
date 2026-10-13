# Mapeamento e Vendas — modelo territorial (09/10/2026)

## Objetivo visual e operacional
- Mapa vetorial real do Brasil, 26 estados mais Distrito Federal, siglas sobre as UFs, visual cinza premium.
- Clique no estado seleciona o recorte; o botão “Ver Brasil” limpa o recorte.
- Calor em ondas interativas aparece **exclusivamente** quando dados georreferenciados e validados forem recebidos da API.
- Cada onda está associada à cidade/município (centroide do município validado), **não à residência** nem ao endereço exato de uma pessoa.
- Filtro `ambos | online | presencial` controla as ondas e os totais; gráfico de pizza ao lado compara os dois tipos para Brasil ou UF selecionada. As fatias e a legenda são clicáveis após existirem resultados; os filtros permanecem disponíveis sem dados.
- Link discreto “Relatório de clientes” abre uma explicação de integração pendente e remete ao cadastro operacional; nenhum cadastro pessoal aparece sobre o mapa.
- Motion/Framer Motion anima painéis, detalhes e pontos. CSS refinado anima pulsos e mantém suporte a movimento reduzido.
- Sem dados de vendas, mapa segue clicável em cinza, indicadores exibem **indisponível (—)** em vez de números falsos.

## Base cartográfica e licença
O arquivo estático `brazil-states.geojson` é derivado de malhas territoriais oficiais IBGE, conforme base aberta:
<https://github.com/henriquemalvar/br-geojson> — distribui `dist/estados.geojson`, com geometria de 27 UFs, nome, sigla e código `cd_geocuf`; licença **CC0 1.0** segundo o repositório de origem.
O mapa renderiza localmente como SVG, sem chamadas a CDN, tokens Google Maps ou dependência de terceiros para obter contornos no navegador.
A localização e o tamanho do calor NÃO são definidos pela malha de estados; exigem dados municipais em `vendas-mapa`.

## Contrato read-only existente
`GET /api/admin/marketing/vendas-mapa`, exige sessão admin e `RELATORIOS_VISUALIZAR`. Implementação atual é **sem integração**:
```json
{
  "source": "sra_luck_operacional",
  "status": "aguardando_integracao",
  "atualizadoEm": null,
  "pontos": [],
  "semGeolocalizacao": null,
  "semCanal": null
}
```

Depois da homologação do mapeamento de vendas, mudar `status` para `pronto` e adicionar array com objetos:
```json
{
  "municipioId": "5300108",
  "municipio": "Brasília",
  "uf": "DF",
  "latitude": -15.79,
  "longitude": -47.88,
  "online": 3,
  "presencial": 2
}
```
**Atenção:** objeto acima é apenas um exemplo do *formato do contrato*, **não é dado real**. Nunca inseri-lo no endpoint ou apresentar como venda.

## Critérios para futura integração
1. Definir o que é venda concretizada. Um contrato só é contabilizado uma vez, com identificador estável e regra de atualização/cancelamento de status.
2. Validar o campo de modalidade contratual (online/presencial), suas regras, e registrar `semCanal` para não classificado.
3. Validar cidade e UF da cliente na ocasião da contratação; normalizar via código de município do IBGE com tratamento explícito para `semGeolocalizacao`. Buscar lat/lon do **centroide municipal**, jamais geocodificar domicílio.
4. Agregar quantidade por `municipioId` e modalidade no backend. Nunca fornecer ao navegador nome, CPF, endereço, documento ou demais dados pessoais neste endpoint.
5. Reconciliar contagem global do endpoint com o relatório-base antes de disponibilizar dashboard. Não assumir que quantidade de clientes = contratos vendidos.
6. Testar segmentos, estado, cidade, comparação, taxa sem denominador, tratamento de ausências, duplicidades e permissão.
7. Validar Preview autenticado e base correta antes de considerar completo.

## Estado de entrega
- Layout/roteamento/navegação e contrato agregado preparados na branch `feat/marketing-annual-forecast-ceo`.
- Nenhuma fonte CRM/BI de vendas municipais foi conectada.
- A visualização do calor depende de informação real e por isso aparece vazia até a integração.
- Não promover a produção sem aprovação expressa.


## Evolução aprovada — modal estadual, catálogo completo e ano de fechamento (09/10/2026)

### Regras de negócio
- Ao clicar em **qualquer um dos 26 estados ou no Distrito Federal**, abrir um modal animado por cima do mapa. O resumo do estado deve conter **contratos do ano de fechamento escolhido**, separados em online e presencial. Fechar o modal não deve apagar o recorte do estado no gráfico comparativo.
- Na lista de municípios, dar destaque, por volume decrescente, aos que possuem **contratos reais no ano e na modalidade selecionados**. Os demais municípios ficam em uma seção expansível e pesquisável. **Toda cidade é clicável**, mesmo sem vendas, para abrir seu resumo (zero somente quando a fonte está validada).
- O selector de **ano fica centralizado na barra superior**, com navegação e lista de anos (2020 até o ano vigente). Alterar o ano provoca uma consulta autenticada nova e atualiza mapa, modal e relatório. O critério é **data comprovada de fechamento/assinatura do contrato**, não `clientes.created_at` nem data de alteração do CRM sem verificação.
- O link discreto **Relatório de clientes** abre um modal separado com filtros herdados de ano, canal e estado. Quando houver dados validados, permite busca, listagem autorizada e exportação CSV; até lá retorna explicitamente `aguardando_integracao` sem dados falsos.

### Catálogo territorial
- O catálogo está em `src/features/marketing/brazil-municipalities.json` e utiliza códigos IBGE. Base de nomes originalmente publicada por `leogermani/estados-e-municipios-ibge`, atualizada com **Boa Esperança do Norte (MT), código IBGE 5101837, instalada em janeiro de 2025**. São **5.571 localidades**, incluindo Brasília/DF, distribuídas nas 27 UFs.
- Os componentes `marketing-state-city-data.ts` e `MarketingStateModal.tsx` fornecem busca tolerante a acentos, prioridade por vendas, seção expansível e resumo de cada cidade.
- A geometria estática é a do estado; o calor futuro utiliza a posição validada do **município**. O modal não afirma a existência de vendas onde ainda não há integração.

### Contratos HTTP atuais
- `GET /api/admin/marketing/vendas-mapa?ano=2026`: resposta autenticada com `ano`, `status`, `pontos` e contagem de registros não localizados/classificados. A API **ainda retorna pendente**; nenhum contador real está ligado.
- `GET /api/admin/marketing/vendas-relatorio?ano=2026`: endpoint autenticado separado, retornando `ano`, `status`, `registros` e `atualizadoEm`. **Ainda retorna pendente, com lista vazia**. A listagem só deve ser habilitada após modelagem e autorização da fonte de vendas.
- Reconciliar rigorosamente o relatório de contratos identificados com os pontos agregados por código IBGE, evitando clientes duplicados e sem equiparar cliente cadastrado a contrato fechado. Registros sem ano de fechamento comprovado não podem integrar recortes anuais.

### Aceitação e riscos para a integração real
1. Validar cada venda com ID de contrato e data de fechamento verificável, classificar online/presencial, vincular município/UF normalizado e deduplicar.
2. Excluir do período qualquer contrato sem data de fechamento comprovada, registrando pendências de cobertura; não inventar data.
3. Gerar totais anuais do país e por estado/cidade que reconciliem com o relatório autorizado (observando contratos sem UF/canal).
4. Verificar que filtros ano, estado e modalidade retornem resultados coerentes e que **cidades sem vendas** sigam disponíveis.
5. Proteger relatório contendo clientes e dados pessoais por sessão/permissão, com filtros server-side/paginação se o volume exigir. Exportações deverão reproduzir somente os registros autorizados.
6. Revalidar TypeScript, testes, build, Preview autenticado e desempenho em estados com centenas de cidades antes de declarar finalizado.


## Modo foco e base de demonstração compartilhada — 09/10/2026

A implementação da branch adiciona **Modo foco** (botão de expandir/reduzir) à cartografia, ampliando o mapa vetorial para ocupar a viewport e preservando a seleção de estados, ondas, filtro de ano e de modalidade. Fechar com o botão ou Escape (quando não houver outro modal aberto).

Há uma **base estática de 162 clientes inteiramente fictícias**, com seis clientes por unidade federativa, distribuídas pelas 27 UFs e pelos anos de fechamento 2022 a 2026. Variam modalidade online/presencial, status `ativo`, `cancelado`, `suspenso`, `negativado` e `aguardando_financeiro`, valores de contrato e parcelas. Cidades e coordenadas municipais foram selecionadas do catálogo público de municípios IBGE; **nomes, contratos e situações são sintéticos**. Não são CPFs, telefones, endereços residenciais ou registros de pessoas reais.

**Integração entre contextos de demonstração**:
- `src/features/marketing/marketing-demo-clients.json` guarda as 162 fichas imutáveis; `marketing-demo-data.ts` fornece a mesma fonte para mapa, comparação de modalidades, anuários e relatório de clientes.
- No Marketing, usar **“Testar com 162 clientes”** (e depois “Sair da demonstração”) para alternar explicitamente. Ativo somente no Vite local e nos domínios específicos de Preview da branch. O mapa real não passa a ter vendas fictícias automaticamente.
- O relatório de clientes e a exportação CSV usam as mesmas fichas sintéticas e exibem rótulos de DEMONSTRAÇÃO.
- A página **`/admin/clientes?demo=1`** abre a visão geral fictícia de Clientes & Contratos, com filtros por UF, modalidade, ano, situação, busca e cartões de indicadores. Os perfis fictícios são **somente leitura** e mostram resumo de financeiro (parcelas previstas/pagas), não usam o drawer operacional nem endpoints de escrita. `/admin/clientes` sem `demo=1` continua sendo o fluxo real sem mistura dos dados.
- **Nenhum INSERT, UPDATE, DELETE, migration, importação de CRM ou alteração de dados reais foi feita.** O modo de demonstração existe somente no frontend em ambiente de desenvolvimento/Preview, sem persistência no Supabase.

**Validação exigida**: testar Focus no desktop/mobile, overlays e Escape, alternar modo real↔demo, conferir 162 fichas/27 UFs, reconciliação das contagens com o filtro anual e com a tabela de clientes, além de TypeScript/build. As métricas reais continuam dependendo da integração de contratos com fechamento comprovado.


## Evolução da demonstração: cadastro → ficha da cliente → financeiro (09/10/2026)

A solicitação posterior do responsável ampliou o objetivo da demonstração: as 162 clientes sintéticas não devem servir apenas ao mapa, mas permitir navegar **desde Clientes até o financeiro de cada contrato**, sem misturar a carteira real.

- Acesso em desenvolvimento/Preview: **Clientes → Testar 162 clientes fictícias** ou `/admin/clientes?demo=1`. Abrir ficha exibe parcelas, valores pagos e saldo fictícios; link leva a `/admin/financeiro?demo=1&cliente=DEMO-0001`.
- **Financeiro → Abrir financeiro fictício**, no mesmo ambiente: lista todos os 162 contratos, com filtro, resumo por cliente, parcelamento completo, vencimentos e simulação local de baixa/estorno. Cada pagamento de teste é **somente uma alteração em localStorage do navegador**, nunca baixa de boleto real.
- Valores financeiros das parcelas são calculados em **centavos inteiros**, distribuindo resíduos para que a soma corresponda ao total contratado, sem erro acumulado de arredondamento. Datas de vencimento mensais são sintéticas; datas de pagamentos originais são hipóteses e não comprovantes.
- O botão **Limpar baixas simuladas** apaga apenas alterações financeiras de demonstração do navegador e restaura o estado fictício inicial. **Sair da demonstração** retorna à tela operacional real. A base sintética está versionada no frontend e pode ser removida depois por PR, sem precisar excluir registros do banco.
- **Limitação importante:** esta fase representa um ambiente de simulação coerente e navegável, **não importa as 162 clientes como registros reais** nem reproduz todos os fluxos operacionais do financeiro (banco, boletos, cobranças, notificações, comprovantes). Para exercitar esses fluxos com persistência, é preciso uma instância operacional DEV separada e homologada, nunca inserir clientes fictícias na produção.
- Este código não altera Supabase, CRM, integrações, produção ou rotinas de cobrança. **Pendente de validação CI, Preview autenticado e avaliação do usuário**; criação de commits não equivale a homologação.


## Inteligência Territorial compacta — continuação de 10/10/2026 (PR #137)

**Diretriz visual atualizada:** não criar grades de muitos cards. O mapa vetorial existente segue como protagonista; usa-se uma barra de camadas/filtros, o painel lateral contextual e **um só painel analítico com abas** (Cidades / Evolução / Origens). Animações continuam usando Framer Motion (API Motion) com preferência de redução de movimentos; imagens generativas nunca podem substituir a geometria verificada do mapa.

**Regra substituída por solicitação explícita:** a interface do estado **mostra somente os municípios com contratos no recorte selecionado**. A antiga seção expansível com municípios sem venda foi removida da apresentação. O cadastro IBGE completo segue no repositório como referência geográfica, mas não entra no ranking.

**Camadas:** Contratos mostra apenas agregados classificados existentes; demonstração usa exclusivamente a base sintética isolada. Leads e Investimento são rotas visuais de leitura com indisponibilidade explícita; não exibem valores, taxa de conversão, CPL, ROI ou regiões quentes sem fontes integradas e reconciliação. Não há integração real do Meta Ads criada neste PR.

**Filtros funcionais com dados disponíveis:** ano de fechamento, UF, online/presencial e origem (esta apenas no modo demonstração). O filtro de origem altera mapa, ranking, gráfico e relatório sintético na mesma coorte. A evolução mensal usa as datas de fechamento sintéticas da demonstração; para produção, só poderá ser exibida depois de confirmar datas reais. As cidades do ranking podem ser clicadas para detalhamento.

**Qualidade:** funções analíticas puras em `marketing-territorial-intelligence.ts`, testes de coorte e verificações TypeScript/CI; sem migrações, novas tabelas, gravação de fakes ou modificação de contas reais. O Preview Vercel precisa ser validado assim que superar o bloqueio diário 402; CI não substitui QA autenticado.

**Fase seguinte (não declarar como pronta):** contratos reais reconciliados → captura e normalização IBGE de leads no formulário/CRM → filtros Fonte/Campanha auditados → dados reais de Meta Ads por divisão geográfica que a API fornecer → métricas CPL/CAC/retorno com atribuição/denominador verificáveis. Não dividir artificialmente gastos por cidade.


## Evolução do mapa de calor territorial — 10/10/2026

**Mudança aprovada:** substituir pontos coloridos piscantes sobre municípios por **pintura do território inteiro da UF** (mapa coroplético), com cores em sequência contínua **laranja-claro → laranja → vermelho**, conforme o número de contratos no ano de fechamento e canal selecionados.

- Cada cidade continua registrada com UF e código IBGE; ela alimenta a soma da UF e continua disponível no modal estadual para consulta detalhada. A tela principal **não desenha pontos nem ondas pulsantes**, mesmo em modo foco.
- A cor é calculada por `src/features/marketing/marketing-state-heat.ts`, somando os volumes municipais: `total_UF = Σ vendas_municípios_UF`. O **estado com mais movimento no Brasil naquele ano e modalidade** estabelece `pico = max(total_UF)`; para qualquer UF, `intensidade = total_UF/pico`.
- O máximo é recalculado quando mudam o **ano de fechamento**, a **modalidade online/presencial/ambos** ou a futura dimensão de movimento (leads/contratos). **Não** recalibrar o pico ao selecionar uma UF ou abrir o modal: isso tornaria cores incomparáveis.
- Zero validado: cinza. **Sem integração**: todos os estados cinza, com mensagem de dados pendentes. Apenas contagens superiores a zero recebem cor quente. O maior movimento relativo à seleção é vermelho intenso, sempre com **quantidade absoluta e UF líder na legenda**, para evitar confundir maior proporção relativa com grande volume absoluto.
- A mudança de filtros pode animar gradualmente o preenchimento uma vez. **Sem piscar, pulsar, círculos sobre clientes nem movimentos repetitivos.** Respeitar `prefers-reduced-motion`.
- A cor ainda representa **contratos fechados**; o filtro de leads, crescimento regional e investimentos em Meta Ads é um evolutivo planejado, **não implementado**, que exigirá métricas separadas para não somar leads e contratos incorretamente.
- O modo de demonstração continua isolado e sinalizado, compartilhando os mesmos 162 registros fictícios entre mapa, cadastros, financeiro e relatório. Dados reais da API continuam com estado de integração pendente.
- A malha real e os modais clicáveis das 27 UFs permanecem, inclusive lista de municípios e acesso ao relatório.

**Critério de validação:** testes de agregação e cores, TypeScript, build, clique nos 27 estados, modo foco, mudança de ano/modalidade, relatório e comparação com a mesma base. Não marcar validação visual nem publicação em Preview sem teste autenticado e verificação do SHA.


### Conciliação com a inteligência territorial compacta (12/10/2026)
A escala deve agregar a mesma fonte filtrada por ano, modalidade e origem utilizada nas análises, mas não recalibrar ao abrir somente um estado. Camadas sem integração validada permanecem cinza. Esta implementação ainda exige CI e homologação visual.


## Ondas municipais e variações de calor — 12/10/2026

- O preenchimento de cada UF utiliza escala contínua **champagne → rosé → vinho**, proporcional ao maior estado do mesmo ano e modalidade; UF sem movimento permanece cinza.
- Cada município com contrato classificado e centroide IBGE validado recebe um ponto interativo; as ondas leves são animadas apenas nas cidades de maior movimento para evitar excesso visual. `prefers-reduced-motion` desativa animações.
- **Sem inventar coordenadas:** quando a fonte informa UF mas não município, `semCidadePorUf` (opcional no contrato de `/api/admin/marketing/vendas-mapa`) permite um marcador estadual distinto em dourado. Ele é incluído no total daquela UF; não cria cidade fictícia.
- A camada de leads não desenha ondas nem manchas enquanto os dados geográficos autorizados do CRM não forem integrados e validados. Nunca reinterpretar `contratos` como `leads`.
- Filtros por ano, modalidade e origem no DEMO, estado, modal municipal, navegação, escalas e relatórios mantêm suas regras existentes.
- `semCidadePorUf` precisa ser gerado no backend após conciliação por UF, contrato e canal. Sua ausência significa que não há informação estadual adicional disponível, **não** que todos os contratos estejam localizados.
