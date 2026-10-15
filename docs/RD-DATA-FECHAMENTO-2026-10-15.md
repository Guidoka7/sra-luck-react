# Importação de faltantes por Data de fechamento

Regra autorizada: nos 15 funis escolhidos, importar negociações com `closed_at` preenchido, independentemente do status e etapa. Preservar as já importadas. Somente alterações posteriores justificam nova consulta de uma negociação conhecida.

## Seleção compatível com a API real

O RD respondeu HTTP 422 a `-id:(...)`: **Invalid operator nin. For use on filter id.** Não usar esse operador nem remover a proteção como fallback.

A passagem anterior foi concluída em 14/10, sem erros, nos mesmos 15 funis, somente status won. Todos os 1.582 registros locais eram won. O modo de complementação usa essa cobertura comprovada:

- lê lost/ongoing, ainda não cobertos pela passagem anterior;
- para won já coberto, consulta somente updated_at posterior ao início daquela passagem, com sobreposição de dois minutos;
- no funil com duas etapas selecionadas anteriormente, consulta as outras etapas ganhas usando os IDs reais do catálogo;
- valida closed_at antes de buscar contato e de importar;
- pula ID já presente no índice local antes de normalizar, buscar cache/contato, atualizar snapshot ou gravar item da cliente;
- mantém a proteção por telefone: outra negociação da mesma cliente fica para revisão, sem sobrescrever;
- usa origem da própria negociação e espelho local, sem carga global de contatos nem busca ampliada de outras negociações do contato.

Cobertura parcial, com erro, filtros adicionais anteriores, catálogo ausente ou dados locais contraditórios geram bloqueio explícito. Nunca presumir cobertura ou fazer leitura geral silenciosa. Segmentos e página ficam no cursor. Após a primeira complementação, as próximas passagens são incrementais por updated_at.

## Execução e publicação

PR #197 consolidado sobre a produção atual, sem perda das correções de modalidades, travas, edições locais e importação incremental. PR #198 corrige os slugs reais com hífen, antes rejeitados pelo validador.

O acionamento dedicado autenticado executa a busca sem esperar a janela diária, mantendo trava de importação, quotas e proteções do agendador. A frequência geral permanece 1.440 minutos. Segredos permanecem no servidor; RD comercial continua somente leitura.

Testar TypeScript frontend/Worker, importação, seleção, cobertura anterior e sanitização de diagnóstico antes do rollout. Conferir deployment READY, health HTTP 200, Admin sem sessão HTTP 401 e resultados reais. Não declarar importação concluída enquanto o cursor não terminar.

## Reversão

Restaurar o critério anterior Ganhas pela configuração administrativa, com controle de versão e auditoria. Não apagar vendas nem reescrever o histórico. O cursor antigo e as execuções anteriores permitem conferir a cobertura. Diagnóstico 400/422 registra apenas mensagens sanitizadas, sem token, dados comerciais ou IDs de clientes.
