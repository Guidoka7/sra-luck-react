# Preview local automatizado — Marketing (Windows + VS Code)

## Objetivo

O VS Code mantém a branch de homologação do Marketing sincronizada com as mudanças enviadas ao GitHub, e o Vite atualiza a interface aberta no navegador sem novo deploy na Vercel.

**Importante:** esta configuração não executa o ChatGPT dentro do VS Code. O ChatGPT altera o repositório GitHub; seu computador verifica a branch a cada 10 segundos, baixa apenas avanços seguros e o Vite aplica HMR. É necessário manter o VS Code e a tarefa abertos.

## Uma vez por computador

1. Instale VS Code, Git for Windows e Node.js 22 LTS (ou outra versão suportada pelo Vite 7/Cloudflare).
2. No terminal PowerShell, confira:

    git --version
    node --version
    npm --version
    code --version

3. Escolha uma pasta exclusivamente para o app. Não reutilize a pasta do projeto da landing page.

    mkdir "$HOME\Documents\Projetos" -Force
    cd "$HOME\Documents\Projetos"
    git clone https://github.com/Guidoka7/sra-luck-react.git
    cd sra-luck-react
    git fetch origin
    git switch --track origin/feat/marketing-annual-forecast-ceo
    npm ci
    code .

4. Na primeira abertura, marque a pasta como confiável **apenas se a reconhecer**. O VS Code pedirá permissão para tarefas automáticas. Escolha **Allow Automatic Tasks in Folder** se quiser iniciar a Preview sempre que abrir essa pasta.
5. Aguarde o terminal mostrar a URL local (padrão http://localhost:5173). Abra http://localhost:5173/admin/marketing.

**Se não iniciar automaticamente:** no VS Code pressione Ctrl+Shift+P > Tasks: Run Task > Sra. Luck | Preview local automático, ou Ctrl+Shift+B.

**Alternativa manual (sem tarefa VS Code):**

    $env:DEV_SYNC_BRANCH = "feat/marketing-annual-forecast-ceo"
    $env:DEV_SYNC_INTERVAL_MS = "10000"
    npm run dev:auto

## Segurança e comportamento

- O monitor só acompanha a branch feat/marketing-annual-forecast-ceo. Se a pasta estiver em outra branch, **não aplica atualizações**.
- Se houver arquivo alterado localmente, a sincronização para até você resolver. **Nunca** roda git reset --hard, git push nem altera main.
- Só aceita merge --ff-only: se a branch divergir, para em vez de sobrescrever alterações.
- npm ci é necessário inicialmente e quando novas dependências forem adicionadas à branch. Se o Vite reclamar de módulo ausente, pare a tarefa e rode npm ci.
- A UI é local, mas APIs/autenticação precisam de **configuração DEV isolada**. Use somente credenciais do ambiente de teste conforme procedimento interno, nunca chaves de produção ou segredos no chat.
- Os arquivos modelos sem credenciais agora estão em .dev.vars.example (Worker) e .env.example (frontend). As variáveis reais não vêm do GitHub.
- Pare o Vite e prepare os arquivos locais no PowerShell:

      Copy-Item .dev.vars.example .dev.vars
      Copy-Item .env.example .env.local

- Preencha SOMENTE credenciais do Supabase DEV. Use o mesmo projeto DEV nas URLs SUPABASE_URL e VITE_SUPABASE_URL.
- Chave SUPABASE_SERVICE_ROLE_KEY só pode existir em .dev.vars, NUNCA em VITE_* ou no GitHub.
- Para gerar CLIENTE_SESSION_SECRET localmente:

      node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"

- Cole o resultado somente em .dev.vars; não envie a chave pelo chat. Login do localhost requer um usuário administrativo existente no DEV e permissão RELATORIOS_VISUALIZAR.
- Reinicie npm run dev:auto após alterar as variáveis. Os arquivos .dev.vars e .env.local são ignorados pelo Git.

- Para interromper: Terminal: Terminate Task, Ctrl+C no terminal ou feche o processo do VS Code.
- O preview local não substitui testes, autenticação e homologação antes de merge ou deploy de produção.

## Resolução de problemas

- git --version, node --version, npm --version falham: instale a ferramenta correspondente e abra um novo terminal.
- GitHub pede login: autentique sua própria conta com acesso ao repositório privado no navegador/Git Credential Manager.
- Porta 5173 ocupada: feche instâncias antigas do Vite, pois o projeto usa strictPort.
- [dev-sync] Alterações locais detectadas: revise git status --short; não descarte arquivos para forçar atualização.
- [dev-sync] Branch atual não corresponde: confira git branch --show-current; selecione a branch correta.
- Tela abre, mas dados reais não carregam: verifique o backend local e a configuração do Supabase DEV com segurança.
- O VS Code não inicia a tarefa ao abrir: Tasks: Manage Automatic Tasks in Folder e autorize.
