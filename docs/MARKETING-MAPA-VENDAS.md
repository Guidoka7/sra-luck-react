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
