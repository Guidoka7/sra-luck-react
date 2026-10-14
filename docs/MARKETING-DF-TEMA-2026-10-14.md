# Correção do mapa do DF e dos campos escuros

Continuação autorizada do ajuste territorial diretamente na main, após print do usuário em 14/10/2026.

## Problemas e resultado

- Busca e seletores de ano apareciam pretos: regras globais `html.dark input/select` com `!important` em `@layer base` venciam as regras locais. Override restrito a `.mk-geo-page` na mesma camada base, com maior especificidade, preserva as superfícies claras e o texto marsala. O tema do restante do admin e do app não é alterado.
- DF aparecia como uma silhueta vazia quando o único cadastro era Brasília sem região. Nesse caso, a silhueta é substituída por uma explicação e orientação para informar a região no perfil, mantendo contagens e ranking.
- Quando há regiões identificadas, o mapa usa a malha oficial das 35 regiões administrativas, incluindo todas as partes de Park Way. Somente regiões com dados reconhecidos são destacadas; ausência de correspondência não é apresentada como prova de zero clientes.

## Fonte geográfica

https://onda.ibram.df.gov.br/server/rest/services/Territorio/Regioes_Administrativas_DF_2025/MapServer/0

Consulta geoJSON em 14/10/2026, EPSG:4326. Coordenadas com 4 decimais; simplificação para exibição com tolerância de 0,0005 graus, preservando os anéis e com variação de área limitada a 1%. O arquivo estático tem cerca de 91 KB. Não exige leituras externas a cada renderização.

A malha territorial tem 35 regiões; o catálogo de localização continua usando as referências verificadas da correção anterior. Não são criadas coordenadas individuais, atribuições presumidas ou regiões a partir do nome genérico Brasília.

## Verificação

- 995 testes aprovados (123 arquivos), incluindo renderização sem silhueta para Brasília genérica, 35 limites, destaque somente das regiões com registros e preservação de MultiPolygon.
- TypeScript frontend/Worker e build aprovados.
- SVG real do componente renderizado e inspecionado com regiões próximas e distantes do DF em cenário isolado de QA.
- Navegador de produção chegou à tela de login. O teste autenticado permanece pendente; não houve modificação de sessão ou configuração de cliente.

Recuperação: reverter exclusivamente este commit; base anterior 0958c1f775ab293e7daba357a6aa05f48033bac6. Não há migração nem alteração de dados no banco.
