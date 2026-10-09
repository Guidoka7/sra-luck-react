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
