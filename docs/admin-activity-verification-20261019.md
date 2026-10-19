# Atividade do Admin — correção e validação

Classificação: CORRIGIR e EVOLUIR. Preserva períodos, colaboradores, telas mais abertas, erros e auditoria; adiciona leitura paginada, cobertura e separação de origens.

## Causa confirmada no código

O cookie administrativo é HttpOnly e restrito a `Path=/api/admin`. O frontend enviava abertura de tela e erro para `/api/monitoramento/*`; nessas requisições o navegador não envia o cookie administrativo. A coleta de acessos ignorava o evento e os erros podiam ficar sem identidade administrativa.

A correção envia os eventos de páginas `/admin` para `/api/admin/monitoramento/acesso` e `/api/admin/monitoramento/erro`, preservando o cookie restrito e a coleta pública da cliente. A exceção à área exclusiva do Dev vale apenas para POST nesses dois coletores; a leitura do histórico continua protegida. A identidade vem da sessão assinada e do colaborador ativo, nunca do payload.

## Consulta de evidência real

Leitura MCP no banco operacional, sem alterações: tabelas presentes; nenhum acesso ou erro identificado como `admin`; 114 alterações dos últimos 7 dias correspondem a identificadores conhecidos de colaboradores. A normalização da auditoria usa formatos como `staff:<id>` e `actor:<id>`, antes ausentes na associação do relatório. Rotinas automáticas são separadas; autores desconhecidos não são adivinhados.

## Contrato

`GET /api/admin/monitoramento-admin?dias=1|7|30` preserva os campos existentes e retorna versão 2, fontes disponíveis/limitadas, janela da consulta e eventos de acesso/erro/alteração. Leitura em páginas de 500, com teto de 10 mil por fonte, corte de tempo estável e indicação de leitura parcial. Timeline reserva espaço para registros da equipe, evitando que rotinas automáticas ocultem toda a atividade humana.

## Verificação operacional ainda necessária

Em ambiente autorizado: entrar com colaborador ativo, abrir duas telas e conferir POST autenticado 201; provocar apenas um erro controlado de QA e conferir identidade pseudonimizada; consultar o relatório como Dev; conferir pessoa, data, rota e origem; recarregar para comprovar persistência. Repetir com perfil sem monitoramento, sessão expirada e origem externa. Não fabricar eventos históricos nem interpretar ausência de logs como ausência de trabalho.

Não houve migração, alteração de registros nem publicação em produção nesta implementação. O Console também precisa da sua atualização correspondente. A base solicitada para o PR do aplicativo é develop; o espelho Git local não disponibilizou a referência develop, então o commit remoto foi preparado sobre a árvore de develop obtida pelo GitHub MCP. Os arquivos de desenvolvimento relevantes foram comparados com a base local para validação.
