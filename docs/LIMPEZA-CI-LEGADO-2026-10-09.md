# Desativação segura dos vínculos de CI legados — 09/10/2026

**Status:** diagnóstico concluído; vínculos antigos **ainda ativos**, nenhuma desconexão executada.  
**Regra:** não apagar sites, projetos, domínios, variáveis ou bases para “resolver” status de build sem comprovar titularidade e ausência de dependências. Não remover o aplicativo Vercel/Netlify do GitHub globalmente enquanto a equipe nova depende do Git.

## Projetos de destino ATUAL (preservar)

| Serviço | Equipe Vercel | Project ID | Repositório |
| --- | --- | --- | --- |
| React | `juntoapp` (`team_RWavVqdMISvOcRW0rtqRCFzm`) | `prj_MRNwqE9pbedtwPOvGUUDN2wVJbFx` | `Guidoka7/sra-luck-react` |
| Dev Console | `juntoapp` (`team_RWavVqdMISvOcRW0rtqRCFzm`) | `prj_QsrusRrmmUGL46OQE13PY9bgvELi` | `Guidoka7/sra-luck-dev-console` |

**Prova**: Vercel confirmou previews `source:git`, `READY`, para PR #124 (React) e PR #19 (Console); teste HTTP externo via GitHub Actions `37967384577` retornou 4/4 HTTP 200 nos endpoints de produção. Nenhum status antigo autoriza desconectar esses dois projetos.

## Projetos Vercel LEGADOS — candidatos a desconexão do repositório

| Equipe Vercel | Projeto | Project ID | Domínio principal histórico |
| --- | --- | --- | --- |
| `guidoka7` (`team_UrSjcAeBhb7iHbFi5SZd6R7n`) | `sra-luck-react` | `prj_oRQTTcGNh3NXFOtG5Er4ehzBi1SO` | `sra-luck-react.vercel.app` |
| `guidoka7` | `sra-luck-dev-console` | `prj_5reAdIf4QCjkokRDAKGUDyweNPfR` | `sra-luck-dev-console.vercel.app` |
| `guidoka7-s-projects` (`team_WBzLPHvTwzV00FkfcrBbo6md`) | `sraluckapp` | `prj_x4lqSgYSZ9wJu5itXG5DICHfWAAU` | `sraluckapp.vercel.app` |
| `guidoka7-s-projects` | `sra-luck-react` | `prj_sGtbpvIgrPO5U0l1O8LmpS2e0Gol` | `sra-luck-react-guidoka7-s-projects.vercel.app` |
| `guidoka7-s-projects` | `sra-luck-dev-console` | `prj_VLmTB4fHQnpE3RFzKzuIOsZ3wTDx` | `sra-luck-dev-console-ten.vercel.app` |

Todos os cinco aparecem vinculados no Vercel Git context ao repositório React ou Dev Console. Os domínios históricos acima **não** são os aliases de produção da equipe `juntoapp`. Contudo, ausência de uso **não foi provada** por analytics/tráfego; não desligar roteamento nem apagar ambientes sem confirmar consumidores.

**Ação permitida somente após validação operacional:** em cada projeto antigo individual, entrar na **equipe antiga correta** → **Project Settings → Git → Connected Git Repository → Disconnect**. Isso desvincula o Git daquele projeto, preservando o projeto e seus deployments existentes (confirmar comportamento e reversão na interface). Referência oficial: https://vercel.com/docs/project-configuration/git-settings

**Não** escolher a equipe `juntoapp`; **não** desconectar instalações GitHub da conta inteira, porque isso arriscaria os projetos novos.

## Netlify legado — site `sraluck`

- Team `g7kmqs` (Netlify id `6ac3e5bafbccab42ccd58a18`), site ID `a3f1bb3e-7b2a-42c5-a1d7-db5484905c45`.
- Página oficial do site: https://app.netlify.com/projects/sraluck
- URL Netlify: `sraluck.netlify.app`. Controle de acesso reporta SSO obrigatório em todos os ambientes.
- Deploy Preview do PR #125 `6ac925ef817d3600085f3140` foi disparado por esse site em 09/10/2026, SHA `f19e1ec`, terminou em `error` no build com saída 2. Portanto o status `netlify/sraluck/deploy-preview` é vinculado a uma integração real, não à Vercel atual.
- Confirmação da fonte (Netlify API) **não** inclui neste conector detalhes de Git Settings nem ação de desconectar repo.

**Mitigação reversível se o site não for necessário como pipeline:** Netlify → `sraluck` → **Project configuration → Developer settings → Continuous deployment → Build settings → Configure → Build status: Stopped builds**. Isso impede builds automáticos de produção, Preview e branch (não é o mesmo que “Stop auto publishing”). Fonte oficial https://docs.netlify.com/build/configure-builds/stop-or-activate-builds/

**Desvinculação definitiva após confirmação:** **Project configuration → Developer settings → Continuous deployment → Repository → Manage repository → Unlink current repository**. A documentação alerta que isso apaga deploy keys e build hooks; preservar inventário deles antes e confirmar que nenhum consumidor depende deles. Fonte oficial https://docs.netlify.com/build/git-workflows/repo-permissions-linking/

**Ferramentas conectadas nesta auditoria:** permitem listar/inspecionar Netlify e Vercel, mas **não oferecem ação de desligar builds no Netlify ou desconectar Git de projeto existente na Vercel/Netlify**. Não simular sucesso nem usar exclusão de projetos para substituir desconexão.

## Aceitação objetiva da limpeza de integrações
1. Proprietário confirma que domínios e deploy hooks históricos não são consumidos por clientes, equipe, webhook, OAuth ou apps móveis.
2. Desconectar **um projeto legado por vez**, anotar project ID e evidência do Git não vinculado na plataforma. Manter `juntoapp` intocado.
3. Suspender builds Netlify (ou desvincular após inventariar hooks), preservando o site e histórico até autorização de encerramento.
4. Em commit **novo de teste** da branch isolada do React/Console, comparar checks: apenas CI, Vercel `juntoapp` e outros serviços desejados devem executar. Checks históricos podem continuar visíveis em commits antigos — não adulterar status histórico.
5. Verificar novos deploys Git de Preview e quatro URLs HTTP públicas retornando 200. Confirmar login funcional e dados de produção por teste de QA separado antes de concluir saneamento do ambiente.
6. Não alterar branch protection/required checks antes de listar os checks realmente exigidos; não retirar proteção só para “ficar verde”.

## Reconciliando main/develop — dependências fora desta limpeza
- PR #117 está aberto contra `develop`; PR #122 já reúne `develop` + #117 contra `main` (133 arquivos). **Não** mesclar direto `develop` nem #117 sobre `main`.
- Em 09/10, branch `develop` ainda estava 53 commits adiante/10 atrás de `main`.
- PR #122 possui CI e segurança aprovados e incorpora retirada dos dois crons Vercel; a produção atual **ainda** tem os dois crons Vercel no `vercel.json` e agendadores correspondentes ativos em `pg_cron` no Supabase. Dois jobs `mensagem-do-dia-diaria` e `notificacoes-financeiras-diaria` tiveram 2/2 execuções sucedidas nas últimas 72 horas. Esse resultado não prova entrega final de mensagens.
- Para reduzir tamanho/risco, o PR #126 propõe **somente** remover esses dois Vercel Cron Jobs de `main` e adicionar teste de regressão; está em rascunho, não foi publicado em produção. É necessário reconciliar PR #122 após eventual integração do PR #126, evitando regressão.
- Antes de PR #122, homologar telas do BI e requisitos formais descritos na própria revisão. `mergeable=true` **não** basta.

**Status do checklist geral:** 2/22 concluídas; limpeza de integrações, redução de crons duplicados e conciliação de branches permanecem abertas até publicação e verificação no ambiente certo.
