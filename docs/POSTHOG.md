# PostHog — Sra. Luck

Capacidade nova de analytics, independente do monitoramento/Guardian existente.
Projeto confirmado pelo responsável: Default project (604507), região US.
A chave phc_ de ingestão é pública e fica no cliente; nunca usar uma chave pessoal aqui.

## Eventos implementados

- sra_luck_tela_aberta: rotas conhecidas e abas conhecidas da cliente.
- sra_luck_login_resultado: sucesso, falha ou dados inválidos do login da cliente.
- sra_luck_falha_tecnica: somente código técnico permitido, nível e status HTTP.

O emissor interno de acessos continua responsável pela auditoria identificada.
PostHog usa identificadores aleatórios em memória, sem vínculo com CPF/cadastro.
Isso permite analisar sessões, mas não medir clientes únicas ou retenção entre sessões com precisão.
Não mede pagamentos ou upload de comprovantes: esses eventos exigem instrumentação própria no sucesso persistido.

## Privacidade e configuração

Replay, autocapture, páginas automáticas, perfis, surveys, heatmaps, performance,
captura de exceções/console e carregamento de scripts extras estão desativados.
before_send reconstrói as propriedades por lista permitida; eventos desconhecidos são descartados.
Não envia nomes, CPF, nascimento, e-mail, valores, arquivos, mensagens/stack de erro,
URLs, query strings, referrers, conteúdo da tela ou corpos de rede.
Geolocalização por IP é desativada nos eventos; o serviço necessariamente recebe
a conexão de rede. Do Not Track é respeitado.

Ativo apenas em builds PROD do Vite (inclui previews). Os eventos têm ambiente
producao para os domínios publicados da Juntoapp: sra-luck-react-tan.vercel.app,
sra-luck-react-juntoapp.vercel.app e sra-luck-react-git-main-juntoapp.vercel.app.
Os demais hosts são homologacao. VITE_POSTHOG_PRODUCTION_HOSTS permite substituir
a lista por domínios exatos separados por vírgula, após novo build/deploy.

Variáveis opcionais:

- VITE_POSTHOG_PRODUCTION_HOSTS: substitui a lista de domínios de produção.
- VITE_POSTHOG_ENABLED=false: desativa a integração após novo build/deploy.
- VITE_POSTHOG_KEY: substitui a chave pública.
- VITE_POSTHOG_HOST: substitui https://us.i.posthog.com.

Fallbacks públicos do projeto confirmado evitam depender de variáveis de servidor.
Não contém credencial de administração. SDK é carregado em chunk separado.

## Verificação e reversão

1. Rodar testes posthog*.test.ts e monitoramento.test.ts, TypeScript e build.
2. No preview, testar login válido/inválido e navegação.
3. Na aba Network, verificar payloads de ingestão: somente propriedades permitidas.
4. Confirmar eventos reais no PostHog e filtrar homologacao/producao.
5. Em produção, confirmar novo deploy e evento real antes de marcar ativação concluída.

Rollback: VITE_POSTHOG_ENABLED=false + rebuild/deploy, ou reverter o commit.
As operações financeiras, autenticação e banco não são alteradas.
