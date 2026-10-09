# Auditoria de infraestrutura — 09/10/2026

> Documento de constatação. Nenhuma mudança de produção é autorizada por este registro.

## Fontes verificadas
- Repositório GitHub `Guidoka7/sra-luck-react`.
- Equipe Vercel `juntoapp`, projetos `sra-luck-react` e `sra-luck-dev-console`.
- Metadados de deploys de produção, aliases e domínios da Vercel.

## Inventário verificado
| Serviço | Projeto | ID Vercel | Commit do último deploy de produção READY observado | Domínio de projeto verificado |
| --- | --- | --- | --- | --- |
| React | sra-luck-react | prj_MRNwqE9pbedtwPOvGUUDN2wVJbFx | cd3fdc303cf9d4010d61dd5678263003a47abde8 | sra-luck-react-tan.vercel.app |
| Dev Console | sra-luck-dev-console | prj_QsrusRrmmUGL46OQE13PY9bgvELi | 43f8969fffae317af6301b3fc32faeb8dc528cf3 | sra-luck-dev-console-eight.vercel.app |

Ambos os deploys consultados tinham estado `READY` e alvo `production`. Isso **não** comprova autenticação, integrações, banco, saúde de endpoints nem automação de publicação. O histórico recente do React contém tentativas de deploy **CANCELED** com alvo nulo (preview); não concluir daí indisponibilidade da produção.

## Divergência de branches
Comparação `main...develop` do GitHub em 09/10: `develop` está 53 commits à frente e 10 atrás da `main` (`status: diverged`). Não fazer merge direto; reconciliar diferenças com testes em branch isolada.

## Documentação a reconciliar, sem alterar regra de negócio
O README atual descreve backend `Cloudflare Workers` como arquitetura alvo e `Vercel Preview` para interface, enquanto os projetos de produção identificados estão na Vercel. Determinar por código/rotas quais responsabilidades estão efetivamente na Vercel e se há Cloudflare ativo antes de reescrever arquitetura.

O README também apresenta regra de liberação cirúrgica `até 90 dias corridos` após termos e quitação e identifica 5 dias úteis como legado. O relatório de auditoria recebido aponta divergência em relação ao código e a `docs/BUSINESS-RULES.md`. Conferir fonte de verdade, decisão de negócio vigente e testes antes de editar a regra. Não assumir equivalência entre prazo de **levantamento financeiro** e **disponibilidade da cirurgia**.

## Próximos testes exigidos
1. Verificar HTTP dos domínios de produção, sem acessar dados de clientes.
2. Confirmar Git conectado, branch de produção e deploy gerado por push, sem publicação de alterações funcionais.
3. Validar banco Supabase correto e fontes de dados; não usar os números do projeto antigo como produção.
4. Reconciliar documentação com código e regra formalmente aprovada.
5. Documentar rollout e rollback antes de mesclar branches.


## Verificação complementar — mesma data
- A API Vercel `get_git_deployment_context` confirma vínculo GitHub dos projetos `sra-luck-react` → `Guidoka7/sra-luck-react` e `sra-luck-dev-console` → `Guidoka7/sra-luck-dev-console`.
- A equipe `juntoapp` consta no plano `hobby`. Avaliar adequação contratual antes de uso comercial continuado; nenhuma alteração de plano foi realizada.
- Tentativas de acesso HTTP a `sra-luck-react-tan.vercel.app`, `sra-luck-dev-console-eight.vercel.app` e ao domínio histórico `sraluckapp.vercel.app` não produziram resposta de aplicação verificável nos ambientes disponíveis para auditoria. **Não** interpretar essa limitação como indisponibilidade dos sites.
- Os deploys `READY` consultados têm metadados GitHub, mas origem `redeploy`. A existência do vínculo não demonstra que um novo `push` provoque publicação automaticamente; este teste permanece aberto.
- Recomenda-se ensaio de publicação isolado em preview sem alterar `main`, seguido por teste explícito de pipeline com autorização e mecanismo de rollback, antes de concluir a tarefa.

## Estado do checklist
**Nenhum item amplo do checklist de 22 tarefas foi marcado concluído.** Este documento é apenas evidência de inventário parcial.
