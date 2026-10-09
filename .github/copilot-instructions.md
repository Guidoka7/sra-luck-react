# Instruções permanentes para GitHub Copilot — Sra. Luck React

Antes de responder sobre este projeto, leia o `AGENTS.md` e siga suas regras de arquitetura, segurança, testes e validação. Não substitua regras aprovadas por suposições.

## Memória do trabalho de Marketing
- **Sempre que a conversa envolver Marketing, Previsão Anual, Mapeamento e Vendas, Supabase DEV, Preview local ou deploy de teste**, leia primeiro **`docs/COPILOT-CONTEXTO-MARKETING.md`**. Este documento guarda o contexto estruturado e os próximos passos da conversa de 09/10/2026.
- Para configuração do VS Code e do servidor local, leia **`docs/MARKETING-VSCODE-LOCAL.md`**.
- A branch de homologação desse trabalho é `feat/marketing-annual-forecast-ceo`; não confundir com a branch principal, `develop` ou produção. As referências de commits/deploys no contexto são um snapshot: **verifique o HEAD e estado atual antes de afirmar que algo foi publicado ou está pronto**.
- Não iniciar toda sessão pedindo novamente as mesmas configurações. Primeiro confira a existência (sem imprimir conteúdo secreto) dos arquivos locais `.dev.vars` e `.env.local`; se presentes, preserve-os. Esses arquivos são ignorados pelo Git e **não precisam ser recriados a cada reinício**.
- Não ler, reproduzir, registrar em log, versionar, enviar ao chat nem copiar para arquivos públicos nenhuma chave `SUPABASE_SERVICE_ROLE_KEY`, `CLIENTE_SESSION_SECRET`, token ou senha. O prefixo `VITE_` é público, jamais usá-lo com credenciais privadas.
- Não confundir URL ou projeto de Supabase PROD com DEV. `supabaseConfigured: true` ou resposta HTTP 200 da SPA **não comprovam** login válido, acesso aos dados ou funcionamento completo da página.
- No Marketing, preservar o visual executivo e os componentes existentes. `Mapeamento e Vendas` está estruturada sem KPIs reais: conectar vendas, funis e origem do CRM somente após validar a fonte e as regras; nunca criar números fictícios.
- Toda entrega precisa de evidência objetiva: testes relevantes, TypeScript, build, comportamento autenticado/Preview quando aplicável. **Não declarar concluído apenas por commit, PR ou deploy READY**.
- Não criar merge para `main`, publicar produção, trocar projetos/segredos ou alterar cobrança do Supabase/Vercel sem autorização explícita do usuário.
- Ao retomar amanhã: ler o contexto, verificar `git status --short` e `git branch --show-current`, confirmar a página solicitada e perguntar apenas o que ainda estiver indefinido.

Para retomar de forma explícita, o usuário pode pedir no chat: **"Copilot, retome o projeto Marketing da Sra. Luck usando docs/COPILOT-CONTEXTO-MARKETING.md"**.
