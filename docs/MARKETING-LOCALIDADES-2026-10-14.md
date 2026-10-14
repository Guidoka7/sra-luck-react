# Movimento territorial por localidade

Pedido: substituir as ondas de calor por uma visualização que permita distinguir cidades e regiões do DF. Alteração autorizada diretamente na main.

Classificação: refinar a leitura territorial e evoluir o reconhecimento das localidades do DF.

## Comportamento

- Brasil: cor e contagem por UF, com acesso pelo mapa ou seletor de estados.
- Estado: mapa ampliado com números vinculados ao ranking de nomes e contagens. Rótulos próximos são afastados com linhas até a posição original; coordenadas não são deslocadas.
- DF: nomes reconhecidos, como Ceilândia e Planaltina, recebem identificadores próprios de localidade. Nunca são enviados ou apresentados como códigos IBGE de municípios.
- Brasília sem região permanece agregada no ranking e não recebe um ponto de Plano Piloto.
- Cidade sem IBGE pode ser reconhecida por nome oficial exato e UF. Código contraditório não é ignorado.
- Grafias com e sem acento são agregadas sem duplicar registros.
- UF sem localidade reconhecida participa do total estadual e é sinalizada como pendente, sem atribuição a uma cidade.
- Ano, modalidade, camadas separadas de clientes/contratos, busca, relatório e proteção de Marketing preservados.

## Fonte e limites

Referências estáticas de 30 nomes distintos da camada oficial SEDUH/SISDIA, consultada em 14/10/2026:
https://sisdia.df.gov.br/server/rest/services/03_TERRITORIAL/Localidades/FeatureServer/0

Consulta: tipo=1, outFields=*, outSR=4326, f=geojson. A fonte contém duas referências de Park Way; usa-se a primeira posição oficial. O catálogo representa as localidades disponibilizadas nessa camada, não afirma cobrir todas as regiões administrativas atualmente existentes. Nomes ausentes ficam pendentes de localização. Não há consulta geográfica externa a cada renderização.

O mapa indica referências das localidades, nunca endereços individuais. Até 60 localidades são exibidas no mapa estadual; todas permanecem no ranking. A visão nacional tem no máximo 27 contagens.

## Fluxo preservado

MarketingMappingSales → endpoint autenticado /api/admin/marketing/vendas-mapa → agrupamento por UF/cidade no Worker → clientes ou negócios CRM ganhos vinculados → adaptador de localidades → mapa e ranking. Nenhuma alteração no banco, exclusão ou consulta individual adicional de clientes foi necessária.

## Validação e recuperação

- Suite completa: 992 testes aprovados antes da última adição de um teste de reconciliação.
- Suite final Marketing: 44 testes aprovados.
- TypeScript frontend e Worker aprovados; build de produção aprovado.
- SVG real do componente renderizado e conferido com localidades próximas do DF. A instalação de Chromium falhou neste ambiente; não houve verificação interativa de navegador.
- Recuperação: reverter exclusivamente o commit desta alteração. O commit anterior é be2bc560f7f6670d1f32f481c062dd66a560c39f.
