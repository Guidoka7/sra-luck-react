---
name: retomar-marketing
description: Retoma o desenvolvimento do módulo Marketing da Sra. Luck React em uma nova sessão do Copilot VS Code, recuperando decisões, branch, estado do Preview, variáveis locais já existentes e próximos passos sem pedir recadastro. Use quando o usuário disser "retomar Marketing", "continuar amanhã", "onde paramos", "reabrir a conversa" ou "Copilot memorize".
---
# Retomar Marketing da Sra. Luck

1. Leia `AGENTS.md`, `.github/copilot-instructions.md` e `docs/COPILOT-CONTEXTO-MARKETING.md`; leia `docs/MARKETING-VSCODE-LOCAL.md` se o pedido envolver execução local.
2. Informe ao usuário, em português, o último estado *documentado* do módulo e a diferença entre funcionalidade implementada, teste CI, deploy Preview e validação autenticada. Não descreva o arquivo de contexto como transcrição literal do chat.
3. Verifique a branch atual e seu estado (se ferramentas locais estiverem disponíveis): `git branch --show-current`, `git status --short` e `git log -1 --oneline`. Não crie commits, faça merge, reset ou deploy automaticamente. Não sobrescreva alterações locais.
4. Confira **somente a existência** de `.dev.vars` e `.env.local` com `Test-Path` / `test -f`; não leia, imprima ou peça seus valores. Se existirem, explique que são persistentes no computador e que basta iniciar `npm run dev:auto` ou a task do VS Code. Não os recrie.
5. Se o usuário quiser implementar algo, faça o menor escopo coerente com a solicitação, a partir da branch correta e das regras de negócio; não invente dados do CRM, datas de cancelamentos ou receitas. Primeiro confirme a fonte de verdade quando faltar.
6. Ao final de uma sessão com decisões, atualize `docs/COPILOT-CONTEXTO-MARKETING.md` com fatos verificáveis, próximos passos e data, sem qualquer segredo.
7. Não alegue ter acesso à memória interna do Copilot ou ao histórico privado da conversa em ChatGPT. Este arquivo é o mecanismo de continuidade compartilhado do repositório.

**Ações proibidas sem autorização explícita:** publicar produção, mesclar `main`, alterar SQL do banco de produção, alterar cobrança/planos ou salvar segredos no repositório.
