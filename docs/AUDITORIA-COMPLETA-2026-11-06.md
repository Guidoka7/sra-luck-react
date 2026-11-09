# Auditoria completa — Sra. Luck (06/11/2026)

**Escopo:** app da cliente, painel Admin, Dev Console (lado do App), backend Worker (regras de negócio, financeiro e agenda), Supabase (migrations, RLS e RPCs), integrações, infraestrutura, CI e dependências.

**Base auditada:** repositório `Guidoka7/sra-luck-react`, commit `0b3887cc`. Esse commit é o merge do PR #224, e `main` e `develop` têm o mesmo conteúdo.

**Método:**
- Leitura do código em 6 frentes paralelas, com cada achado relevante confirmado no código.
- Execução de typecheck, testes, build e `npm audit`.
- Consulta ao histórico da CI no GitHub.

**Limites:** não houve acesso ao banco de produção, ao painel da Vercel nem ao repositório do Dev Console. O que depende desses lugares está marcado como **confirmar em produção**. A seção 8 traz as consultas para isso.

**Legenda de confiança:**

| Rótulo | Significado |
|---|---|
| **Conferido** | lido e confirmado diretamente no código durante esta consolidação |
| **Confirmado** | confirmado no código pela frente de auditoria |
| **Provável** | o código indica o problema, mas o efeito depende de configuração ou de dados |
| **Confirmar em produção** | depende do estado real do banco ou da hospedagem |

---

## 1. Resumo executivo

O sistema tem uma base sólida nas partes mais sensíveis:
- as RPCs centrais do financeiro e da agenda são atômicas e idempotentes;
- a cliente não acessa dados de outra cliente (IDOR bem tratado);
- uploads são validados pelo conteúdo do arquivo, e os logs são sanitizados;
- a fila de webhooks do RD é durável;
- há 1.176 testes automatizados.

O problema não está no núcleo. Está **em volta dele**:
1. **Nada está sendo verificado automaticamente.** A CI não roda desde 22/10 por problema de cobrança no GitHub, e mesmo que rodasse falharia.
2. **O banco não pode ser reconstruído a partir do repositório e não tem backup** (Supabase Free).
3. **Caminhos paralelos ou legados contornam as regras e a auditoria:** rotas antigas de baixa e de agenda, configuração do PIX, token do Dev Console.
4. **A mesma regra existe em vários lugares com resultados diferentes:** elegibilidade, dias úteis e prazo cirúrgico.
5. **Algumas telas prometem o que não existe**, contrariando o AGENTS.md §7: feedback, biometria, Clube, "agenda liberada", paleta do Admin.

### Situação por área

| Área | Situação | Principal risco |
|---|---|---|
| Regras financeiras (RPCs) | 🟢 Boa | Caminhos paralelos que não passam por elas (SL-07, SL-09) |
| Agenda / jornada V46 | 🟡 Atenção | Elegibilidade divergente (SL-03, SL-17) e rotas antigas ativas (SL-09) |
| App da cliente | 🟡 Atenção | Pagamento em dobro (SL-04) e promessas falsas (SL-15) |
| Painel Admin | 🟡 Atenção | Dados truncados sem aviso (SL-08) e configuração sem auditoria (SL-06) |
| Dev Console (lado App) | 🟠 Alto risco | Token equivale a administrador total (SL-05) |
| Segurança / autenticação | 🟠 Alto risco | Login só com CPF + data de nascimento (SL-12) e cron aberto (SL-10) |
| Banco / migrations | 🔴 Crítico | Sem backup e sem reprodutibilidade (SL-01) |
| CI / qualidade | 🔴 Crítico | CI parada e quebrada (SL-02) |
| Integrações / infra | 🟡 Atenção | Trava da Conta Azul, Docker quebrado, falta de timeouts e de alertas |

### Os 10 riscos mais urgentes

1. **SL-01:** sem backup e sem baseline do banco. Uma perda de dados é irrecuperável.
2. **SL-02:** CI parada há 15 dias; o typecheck do Worker falha e 2 testes estão desatualizados.
3. **SL-03:** padrão de 80% em `percentual_minimo_agendar` pode estar bloqueando clientes elegíveis (60%). Confirmar com uma consulta.
4. **SL-04:** parcela com comprovante em análise ainda abre o checkout do Mercado Pago, o que permite pagar duas vezes.
5. **SL-05:** o token do Dev Console vale como administrador total, com papel autodeclarado.
6. **SL-06:** trocar a chave PIX ou o QR Code não deixa auditoria nem pede confirmação.
7. **SL-07:** rotas legadas de baixa aceitam qualquer status, sem auditoria e sem limite de lote.
8. **SL-08:** Financeiro, Central, Relatórios e Previsões são truncados em 1.000 linhas sem aviso.
9. **SL-09:** a linha antiga da agenda cirúrgica continua ativa, com a regra de 90 dias invertida e sem trava de vagas. `DELETE` de uma data apaga agendamentos.
10. **SL-10:** rotas de cron se abrem com `User-Agent: vercel-cron/` quando `CRON_SECRET` não está definido.

---

## 2. Verificações técnicas executadas

| Verificação | Resultado | Detalhe |
|---|---|---|
| `npm ci` | ✅ | Node local 26.12.1; o `.nvmrc` pede 22 |
| `tsc` do app | ✅ | O `tsconfig.json` só inclui `src/main.tsx`, então código fora do grafo de imports não é verificado |
| `tsc` do Worker (`tsconfig.worker.json`) | ❌ 3 erros | Ver abaixo |
| Testes (`vitest run`) | ❌ 3 de 1.176 falham | 1.173 passam |
| `npm run build` no Windows | ❌ | O prebuild monta o caminho como `C:\C:\…` |
| `vite build` direto | ✅ | Bundle do Worker com 3,5 MB; chunk de entrada do app com 435 kB (180 kB gzip) |
| `npm audit` (produção) | ❌ 4 altas | Todas via `@vercel/functions` 3.9.11 → `zod` < 4.6.6 (DoS de memória). O PR #228 do Dependabot corrige |
| `npm audit` (incluindo dev) | 17 vulnerabilidades | 2 críticas (vitest/tinypool), 11 altas, 4 moderadas. Quase todas em ferramentas de desenvolvimento e build |
| CI do GitHub | ❌ não executa | Detalhe em SL-02 |

**Erros do `tsc` do Worker:**
- `src/lib/etapaOperacional.ts:1` e `src/lib/fluxoEtapa.ts:2`: o alias `@/` não é resolvido, porque `tsconfig.worker.json` não tem `paths`. O problema entrou em 21/10 (commits 8c278f5, 28a6fc4, 277f188).
- `worker/notificacoes-lotes.ts:599`: a propriedade `tipo` não existe no tipo do payload de push.

**Testes que falham:**

| Teste | Causa |
|---|---|
| `worker/notificacao-eventos-padrao.test.ts` | Artefato de quebra de linha CRLF no checkout Windows. Passaria no Linux, mas mostra que o teste é frágil |
| `src/features/marketing/marketing-territorial-intelligence.test.ts:31` | Procura o texto `mk-ti-layer-switch` no código-fonte, e esse texto não existe mais. Teste desatualizado |
| `src/features/scheduling/AgendaCalendar.test.ts:43` | Espera os botões "Aumentar vagas" para termos, mas o commit 2f173c3 removeu de propósito. Teste desatualizado |

**Dependências desatualizadas:** vitest 2.1 (a atual é a 5.1), wrangler 4.131 (4.158), supabase-js 2.112 (2.119), react 18 (19), tailwind 3 (4), lucide 0.454 e date-fns 3.

---

## 3. Achados críticos

### SL-01. O banco não pode ser reconstruído a partir do repositório e não há backup

**Evidências:**
- As migrations 052 a 063 foram aplicadas fora do repositório (`supabase/migration_064_…:4-5`).
- 9 funções de produção não têm `CREATE` em nenhum arquivo:
  - `agenda_registrar_comparecimento`, chamada em `worker/admin-agenda-central.ts:1036`, que inicia a janela de 5 dias úteis;
  - `proteger_exclusao_cliente_com_historico_financeiro`, que é a trava contra excluir cliente com histórico;
  - 4 funções `lgpd_*`;
  - o event trigger `rls_auto_enable`;
  - `percentual_minimo_fluxo_agenda`;
  - `gerar_comissao_vendedora_primeira_parcela`.
- O schema `sra_internal` (`scheduler_check` e `scheduler_dispatch`, chamados em `migration_142:12,31`) não existe no repositório.
- O bucket `boletos-clientes`, que guarda comprovantes e carnês, não é criado por nenhuma migration.
- `supabase/schema.sql` tem 264 linhas, cobre 5 tabelas e não contém nada das migrations 140 a 153.
- Pelo `docs/CHECKLIST-ESTABILIZACAO-SRA-LUCK-2026.md` (item 05), os dois projetos estão no plano Free, sem backups automáticos, e nenhuma restauração foi testada.

**Impacto:**
- Se o banco for perdido, a perda é **irrecuperável**.
- Recriar o banco aplicando as migrations em ordem falha na 142.
- Se alguém contornar essa falha, o banco recriado fica **sem a trava de exclusão**. Com o `ON DELETE CASCADE` da migration 025, excluir uma cliente apaga parcelas e agendamentos. O banco também fica sem RLS automático (SL-13).

**Correção:**
1. Exportar o banco de produção **hoje**: `pg_dump` completo (dados e schema) mais os arquivos do Storage, guardados cifrados fora do Supabase.
2. Contratar o plano com backup/PITR.
3. Versionar um `pg_dump --schema-only` como baseline.
4. Criar uma migration de reconciliação com as funções, triggers, o event trigger, `sra_internal` e os buckets.
5. Testar a restauração num clone.

**Confiança:** Confirmado (repositório e checklist). A ausência de backup foi registrada em 09/10 e precisa ser confirmada em produção.

### SL-02. A CI está parada desde 22/10 e falharia mesmo se rodasse

**Evidências:**
- O run 39823452121 (`main`, 0b3887cc) e todos os PRs posteriores falharam com **0 passos executados**. A mensagem do GitHub: *"The job was not started because recent account payments have failed or your spending limit needs to be increased"*.
- Os merges e o deploy na Vercel (que publica direto do Git) estão acontecendo sem nenhuma verificação automática.
- Com a cobrança regularizada, a CI **ainda falharia**:
  - `npm audit --audit-level=high` acusa `zod`;
  - 2 testes estão desatualizados;
  - `npm run lint` falha no Worker.
- Problemas da própria CI:
  - usa `npm install` em vez de `npm ci`;
  - as actions são fixadas por tag, não por SHA;
  - não há gate de deploy;
  - o teste `src/components/cliente/clube/ClubeScreen.test.tsx` nunca roda, porque o `vitest.config.ts` só inclui `*.test.ts`;
  - os testes SQL em `supabase/tests` são scripts manuais.

**Impacto:** o AGENTS.md (§11 e §12) exige TypeScript, lint e build passando. Hoje regressões entram em produção sem ninguém ver: dois testes já ficaram desatualizados e o typecheck do Worker já quebrou.

**Correção:**
1. Regularizar a cobrança do GitHub Actions.
2. Adicionar `paths` ao `tsconfig.worker.json` e corrigir o tipo em `notificacoes-lotes.ts:599`.
3. Atualizar os 2 testes.
4. Fazer o merge do PR #228.
5. Trocar para `npm ci`.
6. Exigir os checks na branch protection de `main` e `develop`.

**Confiança:** Conferido.

### SL-03. Padrão de 80% em `clientes.percentual_minimo_agendar` pode passar por cima da tabela 60/70/80

**Evidências:**
- `migration_010_gestao_parcelas.sql:19` define `set default 80`, e nenhuma migration do repositório remove esse padrão.
- `pode_agendar` (`migration_148:1542-1560`) usa `coalesce(c.percentual_minimo_agendar, <faixa de regras_operacionais>)`. Ou seja, **o valor gravado na cliente tem prioridade sobre a configuração**.
- Os cadastros (`worker/admin-novas-vendas.ts:318-340`, `worker/admin-api.ts:265`) não preenchem a coluna.
- A migration 064 afirma que as migrations 055/059 (fora do repositório) preenchem esse campo por cliente. Não se sabe se existe um trigger que faça isso para clientes novas.

**Cenário (se não houver esse trigger):** cliente 12x criada pela Nova Venda, com 8 de 12 parcelas pagas (66,7%):
- a Central e a Visão geral calculam com 60% e mostram a cliente como elegível;
- o banco exige 80%: o app mostra "não elegível" e a solicitação de liberação devolve `PERCENTUAL_MINIMO_NAO_ATINGIDO` até ela pagar 10 de 12;
- mudar `percentual_12_24x` no Dev Console não muda nada para essa cliente.

**Correção:**
- Rodar a consulta 8.1.
- Se confirmado: remover o padrão, recalcular as clientes afetadas e criar uma RPC única de elegibilidade (ver SL-17).

**Confiança:** Conferido no código. **Confirmar em produção.**

---

## 4. Achados altos

### SL-04. Cliente pode pagar duas vezes a parcela com comprovante em análise (app da cliente)

**Onde:**
- `src/components/cliente/parcelas/ParcelasPrototype.tsx:298-313`: toda linha da lista abre `abrirPagamento`, inclusive as que estão em `pendente_confirmacao`.
- O `PaymentSheet` (`:350-456`) não verifica o status.
- `worker/integrations-core.ts:100-101` só recusa o checkout do Mercado Pago quando a parcela está `pago` ou `suspensa`.

**Impacto:** a cliente que já anexou o comprovante vê "Pagar parcela N" com PIX e cartão, e o checkout é criado normalmente.

**Correção:**
- Abrir um detalhe "comprovante em análise" para essas parcelas.
- Responder 409 no backend quando o status for `pendente_confirmacao`.
- Exibir a taxa de cartão de 5,4%, hoje escondida (`integrations-core.ts:106-107`).
- Tratar o retorno `?pagamento=` do Mercado Pago, que hoje é ignorado.

**Confiança:** Conferido.

### SL-05. O token do Dev Console vale como administrador total, com papel autodeclarado

**Onde:**
- `worker/dev-console-auth.ts:84-109`: com o token `x-dev-console-token`, qualquer `GET /api/admin/*` passa. Escritas passam quando o header `x-dev-actor-role`, enviado pelo próprio portador do token, diz `owner`, `developer` ou `operator`.
- A sessão `dev-console:<ator>` é tratada como cargo `administrativo` (`admin-auth.ts:81-88`).
- Os comentários (`admin-auth.ts:77-80`, `vercel-handler.ts:101-104`) falam em uma "allowlist explícita" que **não existe**. O teste `dev-console-auth.test.ts:61-85` confirma que a escrita é irrestrita.
- **Agravante:** `staff-api.ts:400-423` troca a senha do colaborador (`updateUserById`) **antes** da RPC auditada. Para o ator `dev-console:*`, a RPC falha (`p_actor_auth_id` é uuid), a API responde erro, mas a senha **já foi alterada**. Só a troca de e-mail é revertida.
- A auditoria perde o operador real: pelo menos 7 handlers gravam o UUID sintético `…0046`.

**Impacto:** um token vazado (estático, sem expiração e sem vínculo de IP) permite excluir clientes, fazer baixas e estornos, disparar cobrança em massa, trocar o PIX e redefinir a senha de qualquer administrativo.

**Correção:**
- Allowlist real de rotas e métodos no App, ou escopos dentro do token.
- Token por ambiente, com expiração e assinatura com timestamp.
- Chamar a RPC antes de trocar a senha, ou reverter a troca se a RPC falhar.
- Um helper único de ator para a auditoria.

**Confiança:** Conferido. O risco foi aceito em 28/09 e precisa ser reavaliado com essa dimensão.

### SL-06. Chave PIX, QR Code e demais configurações mudam sem auditoria e sem confirmação

**Onde:**
- `worker/admin-api.ts:315-334`: o `PATCH /api/admin/configuracoes` grava `pix_chave`, `pix_qrcode_base64`, desconto PIX, bloqueio global da agenda e contatos sem inserir em `logs_alteracoes`. No banco só existe o trigger de `updated_at`.
- O `AdminSettingsPanel` não pede confirmação.
- `client-config.ts:166-178` exibe esses valores às clientes.

**Impacto:** quem tiver `configuracoes.gerenciar` ou o token do Dev Console pode desviar pagamentos sem deixar rastro, que é o vetor clássico de fraude interna.

**Correção:** auditoria com valor antes e depois, confirmação explícita, dupla aprovação para PIX e aviso automático a quem administra.

**Confiança:** Conferido.

### SL-07. Rotas legadas de baixa aceitam status livre, sem auditoria e sem limite

**Onde:**
- `worker/admin-api.ts:304`, `PATCH /api/admin/boletos/:id`:
  - com `acao=confirmar`, marca `pago` direto, sem a RPC, sem recebimento e sem log;
  - com outra ação, grava `status: b.status`, qualquer valor enviado.
- `:305`, `PATCH /api/admin/boletos/lote`: recebe `ids` sem limite, usa `status ?? "pago"` e não grava log.
- A rota `/:id` ainda é usada pelo `ClienteDrawer` legado para rejeitar. A rota de lote não tem uso no frontend.

**Impacto:** existe um caminho paralelo às RPCs auditadas e idempotentes de `admin-financeiro.ts`. Uma parcela pode virar "paga" sem entrar em `financeiro_recebimentos`.

**Correção:**
- Remover a rota de lote.
- Restringir a rota `/:id` a rejeitar, encaminhando para a RPC.
- Validar o status por enum.
- Responder 410 para os outros usos.

**Confiança:** Conferido.

### SL-08. Financeiro, Central, Relatórios e Previsões são truncados em silêncio

**Onde:**
- `worker/admin-financeiro.ts:89-97`: lê `boletos_todos` ordenado pelo vencimento mais antigo com `.limit(5000)` e calcula `truncado = count > 5000`. Mas o PostgREST corta em `max_rows`, que é 1.000 por padrão. O aviso só aparece acima de 5.000.
- `worker/admin-agenda-central.ts:196,208`: lê sem `range`.
- `worker/admin-relatorios.ts:196-221`: `fetchClientes`, `fetchBoletos` e `fetchRecebimentos` sem paginação, usados nos relatórios exportados em XLSX e PDF.
- `GET /api/admin/boletos` (`admin-api.ts:303`, usado em Previsões) sem limite.
- O próprio código já tem o helper `todasAsLinhas`, que pagina em blocos de 1.000.

**Impacto:** acima de cerca de 1.000 parcelas, o que equivale a poucas dezenas de clientes em planos de 24x a 72x:
- o Financeiro só enxerga os 1.000 vencimentos mais antigos;
- os indicadores do mês corrente se aproximam de zero;
- os relatórios exportados saem incompletos, sem nenhum aviso.

**Correção:** usar `todasAsLinhas` ou agregação em SQL, e marcar `truncado` quando o número de linhas recebidas for menor que `count`.

**Confiança:** Conferido no código. O `max_rows` real precisa ser **confirmado em produção** (consulta 8.2).

### SL-09. A agenda antiga continua ativa e uma exclusão apaga agendamentos em cascata

**Rotas da agenda cirúrgica antiga:**
- `agendar_cirurgia_data` (`migration_041`) é chamada por:
  - `worker/admin-surgery-flow.ts:256` (`PATCH /api/admin/agendamentos/:id/previsao`);
  - `worker/admin-finance.ts:166`;
  - `worker/admin-api.ts:361` (aprovação de remarcação).
- Essa função **recusa** data posterior à base + 90 dias, que é a regra da migration 039, já substituída pela atual "a partir de termos + 90".
- Ela não verifica vagas, teto mensal, horário nem se a agenda cirúrgica foi liberada.
- `PATCH /ciclo` (`admin-surgery-flow.ts:195-196`) grava `custeio_confirmado_em` e `status_financeiro='pago'` sem baixa.
- A aprovação de remarcação (`admin-api.ts:351-356`) conta as vagas e depois atualiza, sem trava.

**Exclusão de data:**
- `DELETE /api/admin/datas/:id` (`admin-api.ts:308`) apaga a data sem nenhuma checagem.
- A FK `agendamentos.data_id` é `ON DELETE CASCADE` (`schema.sql:77`; confirmado no snapshot de produção, `qa/isolado/schema/02_constraints.sql:214`).

**Impacto:**
- Overbooking cirúrgico e datas válidas recusadas.
- Custeio marcado como pago sem dinheiro registrado.
- Uma chamada apaga agendamentos confirmados ou realizados, junto com comparecimento, quitação e liberação.
- Nenhuma tela usa essas rotas, mas elas respondem para quem tem `AGENDA_GERENCIAR`, `FINANCEIRO_BAIXA_MANUAL` ou o token do Dev Console.

**Correção:**
- Responder 410 em `/previsao`, `/ciclo`, `agendamentos-termos` POST, `liberacao-inteligente`, remarcações e `DELETE datas`.
- Remover `agendar_cirurgia_data`.
- Trocar a FK para `RESTRICT` e criar um trigger `BEFORE DELETE`.

**Confiança:** Conferido.

### SL-10. Rotas de cron aceitam o `User-Agent` como credencial

**Onde:**
- `worker/frase-do-dia.ts:566`: `return !cronSecret && /^vercel-cron\//i.test(user-agent)`.
- Usado por `cron-auth.ts:27` (todas as `/api/cron/*`) e por `/api/internal/notificacoes/despachar` (`admin-notificacoes.ts:472`).
- O `vercel.json` não tem `crons`, então esse fallback não tem uso legítimo.
- `CRON_SECRET` não está no `.env.local.example`.
- Não há tamanho mínimo para `CRON_SECRET` nem para `NOTIFICACOES_CRON_SECRET`.

**Impacto:** em qualquer ambiente sem `CRON_SECRET` (Coolify, Cloudflare, ambiente novo), basta o header `User-Agent: vercel-cron/1` para disparar:
- cobranças às clientes;
- push;
- sincronização com RD e Conta Azul (o projeto já foi pausado por uso em 30/09);
- chamadas ao Gemini.

**Correção:** remover o fallback e exigir segredo de 32 caracteres ou mais (fail-closed).

**Confiança:** Conferido. Se a Vercel tem `CRON_SECRET` definido precisa ser **confirmado em produção**.

### SL-11. Envio em massa de cobrança ignora o intervalo e os lembretes podem duplicar

**Onde:**
- "Enviar agora para todas" (`forcar`) pula a checagem de frequência (`worker/admin-notificacoes.ts:401-410`).
- O `POST` e o `PATCH` da automação não gravam log (`:573-582`).
- Os lembretes fazem "consulta e depois insere" (`:335-339`, `:406-410`), e `registrarNotificacao` (`:222-230`) não preenche `chave_dedupe`. Por isso o índice único da migration 093 não se aplica.
- Com a Central de lotes ligada, os botões retornam `ignorado` e a tela mostra "0 envios" (`:449-451`).

**Impacto:**
- Cada clique, inclusive vindo do Dev Console, reenvia cobrança a todas as inadimplentes.
- Execuções concorrentes (pg_cron, disparo manual, retentativa) duplicam avisos.
- O checklist já registra 6 avisos de atraso sem chave.

**Correção:** cooldown no servidor, chave de dedupe determinística (tipo + cliente + janela) com `ON CONFLICT DO NOTHING`, e log com o ator e a contagem.

**Confiança:** Conferido.

### SL-12. Login da cliente só com CPF e data de nascimento, em sessão de 30 dias que não pode ser revogada

**Onde:**
- `worker/index.ts:169-280`: limite de 8 tentativas por IP e 16 por CPF a cada 15 min, em janela fixa, sem escalonamento e sem segundo fator.
- `worker/session.ts:4,114-116`: o cookie dura 30 dias. O logout só apaga o cookie, não invalida a sessão.
- `GET /api/admin/clientes` (`admin-api.ts:228-263`) entrega CPF e data de nascimento de toda a carteira a qualquer perfil de clientes, agenda ou financeiro.
- A resposta 403 "acesso não disponível" só aparece quando o par CPF/data está correto, o que confirma credenciais válidas.

**Impacto:**
- CPF e data de nascimento circulam em vazamentos massivos.
- Com o ano de nascimento conhecido, as 365 datas possíveis se testam em menos de 6 horas.
- Qualquer colaborador consegue entrar como a cliente. Lá dentro, dá para ver o financeiro, cancelar o agendamento, enviar comprovante e resgatar pontos do Clube.

**Correção:**
- Segundo fator (OTP por WhatsApp, SMS ou e-mail) ou PIN no primeiro acesso. O PR #146 está aberto desde 10/10.
- Bloqueio progressivo por CPF.
- Sessão mais curta e revogável no servidor.
- Projeção mínima de dados para a equipe.
- No Admin: MFA, proteção contra senhas vazadas e CAPTCHA no Supabase Auth (a anon key pública permite contornar o rate limit do Worker indo direto ao GoTrue).

**Confiança:** Confirmado.

### SL-13. O RLS e os grants dependem de objetos fora do repositório, e o SQL versionado é permissivo

**Evidências:**
- Tabelas criadas sem RLS e sem `REVOKE`:
  - `login_rate_limits` (016);
  - `datas_liberacao_financeira` (011);
  - `solicitacoes_liberacao_financeira` (016);
  - `solicitacoes_remarcacao_agendamento` (017);
  - `boletos_corrompidos_9001_backup` (021).
- Policies `admin_full_access_*` com `auth.role()='authenticated'` FOR ALL, que nenhuma migration remove: `schema.sql:249-258` e as migrations 006, 010, 036 e 043.
- `reservar_janela_credito` é SECURITY DEFINER e nunca recebe `REVOKE` (023).
- A view `vw_previsao_elegibilidade` não tem `security_invoker` (026).
- Em produção isso está mitigado pelo event trigger `rls_auto_enable` e por remoções manuais, nenhum dos dois versionado.

**Impacto:** qualquer ambiente montado a partir do repositório (QA, staging ou uma restauração) nasce exposto:
- anon consegue apagar `login_rate_limits` e anular o limite de tentativas do login;
- qualquer JWT `authenticated` lê e grava logs, notificações e conciliação.

**Correção:**
- Uma migration explícita com `DROP POLICY`, `REVOKE … FROM anon, authenticated` e o event trigger.
- Uma verificação na CI que reprove `SECURITY DEFINER` sem `REVOKE`.

**Confiança:** Confirmado no repositório. Em produção está mitigado, segundo a auditoria de 09/10.

### SL-14. Infraestrutura: trava da Conta Azul só na Vercel e imagem Docker que não sobe

**Trava da Conta Azul:**
- `contaAzulBloqueadaNoAmbiente` (`worker/conta-azul.ts:515-519`) devolve `false`, ou seja, **liberado**, quando `VERCEL_ENV` não existe, como no Coolify ou no Cloudflare.
- O Coolify usa o Supabase de produção (`docs/COOLIFY-DEPLOY.md`).

**Imagem Docker:**
- A etapa final do Dockerfile copia só `dist`, `api/index.ts` e `server`, sem `node_modules`.
- `api/index.ts:1` importa `@vercel/functions`, então a partida falha com `ERR_MODULE_NOT_FOUND`. O problema entrou em f172674 (06/10).

**Impacto:** um ambiente de contingência pode sincronizar baixas da Conta Azul no banco de produção, e o próprio ambiente de contingência está quebrado.

**Correção:**
- Inverter a trava: bloqueada, exceto com `CONTA_AZUL_PRODUCAO_PERMITIDA=1`, independente da hospedagem.
- Empacotar `api/index.ts` com esbuild e adicionar à CI um smoke test do contêiner.

**Confiança:** Conferido.

### SL-15. Telas que prometem funções inexistentes (AGENTS.md §7)

| Onde | O que a tela mostra | Realidade |
|---|---|---|
| `src/components/cliente/FeedbackConclusao.tsx:30` | botão "Avaliar minha experiência" no dia da cirurgia | `POST /api/cliente/feedback` não existe no Worker (404), então dá erro sempre |
| `src/pages/client/MaisTab.tsx:109-155` | "Biometria ativada" | grava só `localStorage`, que ninguém lê. Não protege nada (o PR #124 que remove está aberto) |
| `homeCampaigns.ts:98-139`, `AcessoRapido.tsx:11`, `BottomNav.tsx:21`, FAQ em `MaisTab.tsx:28` | Clube: "Ver meus prêmios", "Indicar uma amiga", aba "Prêmios" | a aba `ClubeScreen.tsx` é só um aviso "Em desenvolvimento" |
| `ParcelasPrototype.tsx:296`, `worker/client-boletos.ts:73` | contrato sem parcelas aparece como "totalmente quitado" | `quantidade_parcelas` cai para **12**, inventando "Plano 12x" e "0/12" |
| `PagamentoProgressBar.tsx:21-22,101` | "Sua agenda já está liberada" só pelo percentual | o fluxo real ainda exige liberação, levantamento, custeio e termos. Há também o erro "Faltam apenas 1 parcelas" |
| `src/features/admin/adminAppearance.ts:39-45` | paleta do painel personalizável | as variáveis só alimentam o `AdminModuleShell`, que nunca é renderizado. O controle não muda nada |
| `MaisTab.tsx:9,172` | telefone `0800 000-5282` e selo "Plano ativo" | valores fixos no código, que ignoram a configuração e o status real do contrato |

**Correção:** retirar ou desabilitar cada um até existir backend real. Os slides do Clube também podem estar desligados no `home_campanhas_config` e precisam ser **confirmados em produção**.

**Confiança:** Conferido (feedback, Clube, quitado e 12x) e Confirmado (os demais).

---

## 5. Achados médios

### Regras de negócio e financeiro

- **SL-16. Relatórios leem uma coluna que não existe.**
  - `worker/admin-relatorios.ts:224,468` seleciona `agendamentos.prazo_cirurgico_dias_extras`, que não existe em nenhuma migration (a coluna real é `agenda_cirurgica_prazo_ajuste_dias`, da migration 064).
  - Os relatórios do prazo cirúrgico devem estar retornando erro 42703.
  - Conferido. Confirmar em produção.
- **SL-17. A elegibilidade está implementada em 6 ou mais lugares, com resultados diferentes.**
  - SQL `pode_agendar`: o limiar sai de `quantidade_parcelas` e o percentual é arredondado a 1 casa.
  - `worker/agenda-elegibilidade.ts:20`: o limiar sai da contagem de boletos e ignora a exceção por cliente.
  - `worker/eligibility-forecast.ts:22-30`: tabela fixa, que ignora `regras_operacionais`.
  - No frontend: `src/lib/regrasOperacionais.ts:64` e `useClienteCadastro.ts:520`.
  - O leitor de carnê não atualiza `quantidade_parcelas`.
  - Também duplicados: os dias úteis têm 4 implementações mais uma RPC, e o prazo cirúrgico tem 3 (a da Central usa UTC).
  - Correção: uma RPC `elegibilidade_cliente` e uma fonte única de prazo, sempre lidas do banco.
- **SL-18. A data de pagamento gravada é a data da validação, em UTC.**
  - `financeiro_validar_comprovante` usa `data_pagamento = current_date` (`148:758,764`).
  - Consequências: a missão "parcela em dia" do Clube falha e os relatórios se deslocam de um dia.
  - Correção: usar a data do comprovante, com padrão `timezone('America/Sao_Paulo', now())::date`.
- **SL-19. A quitação usa o saldo congelado no levantamento.**
  - `agenda_registrar_quitacao` (`148:120`) distribui `financeiro_saldo_restante` sem comparar com o que está aberto hoje, e marca como pagas parcelas `pendente_confirmacao`.
  - Consequências: a diferença é lançada como "juros", e um comprovante pendente é absorvido.
  - Correção: bloquear e exigir reconfirmação quando houver divergência.
- **SL-20. A receita administrativa pode estar errada.**
  - É calculada como fração de `custo_total` (`financeiro-calculos.ts:23-28`), mas editar valores, "gerar parcelas" e o leitor de carnê não atualizam a taxa.
  - Correção: derivar do ciclo ativo, ou da soma das parcelas menos a carta.
- **SL-21. A previsão cirúrgica ignora o intervalo de 90 dias.**
  - `agenda_confirmar_previsao` (`094:114`) aceita previsão logo após os termos e já compromete o teto do mês.
  - `ProcessoTab.tsx:28` usa 90 fixo, sem ler a configuração.
- **SL-22. Fluxos que consultam e depois gravam, sem trava:**
  - escolha da forma de quitação: o índice único não cobre `aprovada`, então um duplo clique duplica;
  - remarcação "única" (`client-agenda.ts:512-559`);
  - gerar parcelas (`admin-parcelas.ts:313-364`, sem idempotência);
  - estorno "reabrir" (`:394-440`);
  - excluir parcela (`:375-391`).
  - Correção: levar para RPCs com `FOR UPDATE` e chave de idempotência.
- **SL-23. Dois drawers de cliente com dois caminhos de plano financeiro.**
  - O legado `src/components/admin/ClienteDrawer.tsx` (Financeiro avançado) chama `salvar_plano_financeiro_cliente_v2`, sem a idempotência do drawer novo.
  - O botão Excluir aparece sem checar permissão.
- **SL-24. O status do contrato não bloqueia a jornada.**
  - Um contrato suspenso ou negativado consegue solicitar a liberação e agendar.
  - É uma decisão de negócio pendente (`status_contrato` é ignorado por `pode_agendar` e pelas reservas).

### Segurança e auditoria

- **SL-25. O PATCH de cliente altera campos sensíveis sem auditoria.**
  - `admin-api.ts:266` altera `cpf` e `data_nascimento` (as credenciais de login), `valor_contrato`, `taxa_administrativa_percentual` e `ativo`, este último fora de `clientes_arquivar`.
  - `admin-carnes.ts:52-63` intercepta todas as mutações de `/api/admin/clientes/*` e exige `financeiro.baixa_manual`. Na prática, isso obriga a dar permissão financeira a quem só edita cadastro.
- **SL-26. Notificações da cliente vão por broadcast Realtime público.**
  - `admin-notificacoes.ts:250-254` e `admin-parcelas.ts:35` enviam pelo canal `notificacoes-cliente:${id}` sem `private: true`, e a anon key está no bundle.
  - Só a página legada escuta esse canal.
  - Correção: remover o broadcast, ou usar canal privado com policy.
  - Provável.
- **SL-27. Um único segredo serve para tudo.**
  - `CLIENTE_SESSION_SECRET` assina as sessões de cliente, admin e equipe, o state do OAuth e o rate limit, e também deriva a **chave AES do cofre de credenciais** (`integrations-credenciais.ts:90-96`).
  - Rotacionar esse segredo torna todas as credenciais ilegíveis, sem erro visível.
  - Correção: segredos separados (HKDF), com `key_version`.
- **SL-28. O RBAC libera por padrão e a interface nem sempre esconde ações proibidas.**
  - `admin-route-permissions.ts:47,72` devolve `null` para rota não mapeada, liberando qualquer colaborador.
  - `pode(null)` devolve `true` enquanto o perfil carrega (`lib/adminAccess.ts:36-39`).
  - Agenda, Clube e Relatórios mostram botões que terminam em 403.
  - Quem tem só "Ver Previsões" recebe 403 na página inteira.
  - As permissões estão definidas em três lugares.
- **SL-29. A lista de clientes do Admin traz tudo, com dados pessoais completos, a cada 30 segundos.**
  - `admin-api.ts:228-263` e `clientes/page.tsx:193`.
  - O cache em `sessionStorage` não é limpo no logout.
  - Exportações CSV feitas no navegador (mapa cirúrgico e Marketing) não exigem permissão nem registram log, e o mapa não neutraliza fórmulas.
- **SL-30. Não há Content-Security-Policy em nenhuma hospedagem.**
  - `public/_headers` (Cloudflare) não tem headers de segurança.
  - O IP do rate limit vem do primeiro `x-forwarded-for`, que pode ser falsificado fora da Vercel.

### App da cliente

- **SL-31. Tratamento de sessão.**
  - `SessionGate.tsx:39` trata um 503 temporário como logout.
  - `AgendaPage.tsx:76` reconhece o 401 comparando o texto da mensagem.
  - Um 403 (acesso revogado) deixa os dados na tela e no cache.
  - O logout não cancela o push: a rota `/api/cliente/push/unsubscribe` não tem chamador, então num aparelho compartilhado chegam avisos da cliente anterior.
- **SL-32. Dados internos enviados ao navegador.**
  - `worker/client-boletos.ts:51` usa `select("*")`, que inclui `observacoes` (nota interna do Admin) e `suspensa_por`.
  - O resultado fica no `localStorage` por 7 dias.
- **SL-33. Regressões em relação ao PWA.**
  - A cliente não consegue ver, trocar ou excluir o comprovante (as rotas existem).
  - O motivo da recusa não é exibido.
  - Parcela rejeitada e vencida aparece sem encargos e como "vence hoje", mas o checkout cobra os encargos.
  - Não existe tela para remarcar ou cancelar, e as rotas estão sem consumidor. Essa decisão precisa ser documentada.
- **SL-34. Polling excessivo.**
  - `/api/cliente/agenda` a cada 15 s, mesmo com a aba escondida, e mais a cada 30 s.
  - `/api/cliente/boletos`: três consultas paralelas a cada 30 s.
  - Notificações a cada 15 s, e **cada GET dispara um despacho de push** (`worker/index.ts:604-607`).
- **SL-35. Acessibilidade.**
  - Zoom bloqueado (`index.html:96` com `user-scalable=no`, mais o `preventDefault` no `gesturestart`).
  - 106 linhas com fonte de 8 a 10 px.
  - Contraste de 2,2 a 3:1 nos rótulos do login.
  - Modais sem `role="dialog"`, Escape ou controle de foco.
  - `<button>` dentro de `<button>`.
- **SL-36. Mensagens de erro técnicas.**
  - `res.json()` sem `catch` gera "Unexpected token '<'".
  - O login diz "Dados inválidos" para qualquer erro, inclusive rede e 429.
  - O cliente HTTP com retry (`apiJson`) só é usado em 3 telas.

### Integrações, operação e banco

- **SL-37. Renovação de token OAuth sem trava entre instâncias.**
  - No RD, a trava é um `Map` local e a gravação é feita em 3 upserts separados.
  - Na Conta Azul, se a RPC da trava der erro, o código segue sem trava.
- **SL-38. `fetch` sem timeout.**
  - Mercado Pago (que também não envia `X-Idempotency-Key`), a validação do Gemini (com a chave na URL) e o Web Push num laço sequencial dentro do cron.
- **SL-39. O webhook do RD pode ser redirecionado.**
  - `garantirWebhooksRd` aponta o webhook para a URL do ambiente que executou, e um preview pode tomar o webhook de produção.
- **SL-40. O push disparado pelo banco provavelmente recebe 401.**
  - A migration 093 envia o segredo do cofre, mas `/despachar` só aceita o segredo de ambiente.
  - A falha é silenciosa, e os avisos com mais de 48 h são descartados.
- **SL-41. A tela promete sincronização a cada 15 min, mas o job roda 1 vez por dia** (migration 126).
- **SL-42. Não há alertas.**
  - `executarMonitoramentoPreventivo` nunca é chamado.
  - As respostas do `pg_net` não são conferidas.
  - Os logs vão só para o stdout.
  - O workflow de health citado em 09/10 não existe.
- **SL-43. Controle de migrations.**
  - Não há registro de "o que foi aplicado onde": produção tinha 147 registros contra 139 arquivos.
  - O README do Supabase está desatualizado.
  - Migrations destrutivas (010, 021 e 147) podem ser reexecutadas sem guarda.
  - Não há rollback para 140 a 153, com exceção da 148. **A 147 é a mais crítica.**
- **SL-44. Rotas ativas dependem de tabelas que não aparecem no snapshot de produção.**
  - `contratos_credito` e outras tabelas das migrations 022 a 024, usadas em `journey.ts`, `credit-ops.ts` e `admin-reports.ts`.
  - Suspeita, confirmar em produção.

---

## 6. Achados baixos e dívida técnica

**Build e ambiente:**
- `scripts/tema-escuro-cliente.mjs:19` e `scripts/copiar-ocr.mjs:13` usam `new URL(..).pathname`, o que quebra o build e o dev no Windows. Trocar por `fileURLToPath`.
- O prebuild reescreve um CSS versionado.
- Versões de Node desalinhadas: 22 no `.nvmrc`, 24 no Docker, `target node20` no esbuild e `@types/node` 20.

**Código morto, que nem passa pelo typecheck:**
- `src/app/` legado do Next: `layout`, `page`, `login`, `agenda`, `admin/page` e `admin/login`. Atenção: `admin/(painel)` está em uso.
- `src/middleware.ts`, `lib/session.ts`, `lib/supabase/*` e `lib/webPush.ts`, que importam pacotes não instalados.
- Componentes sem uso: cerca de 12 da cliente e 8 do Admin, entre eles `CompactClientForecastDrawer` (556 linhas) e `integracoes/page.tsx` (29 KB).
- CSS sem nenhum import.

**Legado de deploy:**
- `netlify.toml`, `next.config.js` (CJS num pacote ESM), `deno.lock`, `NETLIFY-*.md` e `.vercel-redeploy`.
- `scripts/notificacoes-cron.mjs` órfão.
- Documentos que citam o Vercel Cron, que não existe mais, e `api/[...path].ts`, que também não existe.
- `docs/COOLIFY-DEPLOY.md` manda criar tarefas que duplicariam o pg_cron.

**Manutenibilidade:**
- `worker/admin-api.ts` tem 48 KB em 488 linhas, com handlers inteiros numa linha só (até 2.646 caracteres).
- Os arquivos de Marketing têm linhas com 800 caracteres ou mais.
- `central-v46.css` tem 5.713 linhas e 981 cores hex distintas.
- São cerca de 3.875 hex no Admin e 400 linhas TSX com hex na cliente; os tokens existem, mas são contornados.
- O modo escuro da cliente é gerado por regex.

**Repositório:**
- 226 branches remotas e 30 PRs abertos, alguns desde 08/10: #119 Android, #120 iOS, #122 reconciliação, #176 renegociação, #205 baixa manual e #146 PIN.

**Configuração:**
- O `.env.local.example` não documenta cerca de 20 variáveis usadas no código, entre elas `CRON_SECRET`, `DEV_CONSOLE_SERVICE_TOKEN`, `CONTA_AZUL_*`, `RD_*`, `GEMINI_*` e `FCM_SERVICE_ACCOUNT_JSON`.
- `INTEGRATION_MODE`, citado no AGENTS.md, nunca é lido pelo código.

**Banco:**
- 18 funções `loadtest_*` e 17 apelidos em produção, sem uso.
- Tabelas de backup sem prazo de retenção.
- `logs_alteracoes`, `notificacao_logs` e `integracao_fila` crescem sem limite.
- Falta índice em `logs_alteracoes.acao`.

**App da cliente:**
- Hook de teste `localStorage "sra-luck-test-date"` ativo em produção (`MomentoEspecialCelebracao.tsx:10-20`).
- Cache da foto de perfil pela chave das iniciais.
- O bundle inicial carrega o CSS e o shell do Admin e 4 famílias do Google Fonts.
- O service worker tem cache sem limite e é registrado duas vezes.
- Erro de português: "Atinga" deveria ser "Atinja".

**Diversos:**
- `google-services.json` está versionado, embora a documentação diga que não. A chave é pública, mas precisa de restrição por pacote e SHA-1.
- O webhook do Mercado Pago não valida a idade do `ts`.
- Push pode ficar preso no estado `enviando`.
- A senha do Marketing tem corrida no limite de tentativas.
- Feriados não são considerados nos dias úteis (limitação documentada).
- `/admin/<rota inexistente>` mostra a Visão geral em vez de 404.
- O Marketing não tem modo escuro.

---

## 7. Pontos fortes

- **Financeiro atômico:**
  - `financeiro_baixar_boleto` e `financeiro_validar_comprovante` travam a linha, conferem a chave de idempotência e gravam no ledger `financeiro_recebimentos`, que tem `idempotency_key UNIQUE`;
  - o reparcelamento e a renegociação usam `FOR UPDATE`, idempotência e assinatura da prévia;
  - os triggers protegem o histórico arquivado;
  - os centavos são distribuídos como inteiros no SQL.
- **Agenda serializada:**
  - reserva de termos com trava na linha da data;
  - reserva cirúrgica com trava e advisory lock no teto mensal;
  - o intervalo de +90 dias tem uma única implementação em SQL, configurável;
  - a liberação exige comparecimento **e** quitação, no fuso de São Paulo.
- **Isolamento da cliente:** todas as rotas `/api/cliente/*` filtram pelo `clienteId` da sessão.
- **Uploads:** validados por magic bytes, com nome UUID, sem upsert e URL assinada de 300 s.
- **Autenticação:**
  - HMAC com comparação em tempo constante;
  - cookies HttpOnly, SameSite=Lax e Secure, com path restrito;
  - rate limit atômico com chaves HMAC (CPF e e-mail nunca em claro);
  - checagem central de Origin.
- **Integrações:**
  - fila do webhook RD com idempotência, lease, backoff e dead-letter;
  - Conta Azul somente leitura imposto no código;
  - Mercado Pago com HMAC e conferência humana;
  - cofre AES-GCM com valores mascarados;
  - FCM com proteção contra SSRF.
- **Observabilidade:**
  - logs JSON com redaction, `requestId` e pseudonimização por HMAC;
  - PostHog com allowlist, sem PII;
  - segredos de cron guardados no Vault.
- **Frontend:**
  - tesseract, pdfjs, pdf-lib e PostHog são carregados sob demanda;
  - o `xlsx` não vai para o navegador;
  - há recuperação de versão após deploy;
  - não há `console.log` nem TODO esquecidos;
  - o calendário nunca inventa horários;
  - há bloqueio de duplo clique nas ações principais.
- **Equipe:** não há escalada de privilégio, há trava contra se trancar fora, e a exclusão só ocorre sem histórico.
- **Documentação:** é rica (AGENTS.md, BUSINESS-RULES, AI-CODEMAP e as auditorias anteriores), com rastreabilidade de decisões.

---

## 8. Consultas para confirmar em produção (`xkoewdrblitvzxqpnvfk`)

```sql
-- 8.1 SL-03: padrão e distribuição do percentual mínimo
select column_default from information_schema.columns
 where table_schema='public' and table_name='clientes' and column_name='percentual_minimo_agendar';
select quantidade_parcelas, percentual_minimo_agendar, count(*)
  from public.clientes where arquivado_em is null group by 1,2 order by 1,2;
select tgname, pg_get_triggerdef(t.oid) from pg_trigger t
 where tgrelid='public.clientes'::regclass and not tgisinternal;

-- 8.2 SL-08: limite de linhas do PostgREST (também visível em Settings → API → Max rows)
select count(*) from public.boletos;  -- comparar com 1000

-- 8.3 SL-16: a coluna usada pelos relatórios existe?
select column_name from information_schema.columns
 where table_name='agendamentos' and column_name in ('prazo_cirurgico_dias_extras','agenda_cirurgica_prazo_ajuste_dias');

-- 8.4 SL-01 / SL-43: o que foi aplicado
select version, name from supabase_migrations.schema_migrations order by version;

-- 8.5 SL-13: RLS automático e grants para anon/authenticated
select evtname, evtenabled from pg_event_trigger;
select schemaname, tablename, policyname, roles, cmd, qual from pg_policies order by 1,2;
select routine_name, grantee from information_schema.role_routine_grants
 where grantee in ('anon','authenticated') and routine_schema='public';

-- 8.6 SL-09: FKs em cascata
select conrelid::regclass, conname, pg_get_constraintdef(oid) from pg_constraint
 where contype='f' and confdeltype='c' order by 1;

-- 8.7 SL-11: notificações duplicadas
select cliente_id, tipo, created_at::date, count(*) from public.notificacao_logs
 group by 1,2,3 having count(*)>1 order by 3 desc limit 50;
```

**Na Vercel e no Supabase, confirmar também:**
- se `CRON_SECRET` e `DEV_CONSOLE_SERVICE_TOKEN` estão definidos e têm 32 caracteres ou mais;
- o plano da Vercel: Hobby não permite uso comercial (registrado em 09/10);
- se o Realtime tem "public access" desligado;
- o plano e o backup/PITR do Supabase;
- a branch protection no GitHub.

---

## 9. Plano de ação recomendado

### Fase 0 — esta semana (operacional, quase sem código)

1. Regularizar a cobrança do GitHub Actions (SL-02).
2. **Fazer backup completo do banco e do Storage hoje** e contratar backup/PITR (SL-01).
3. Rodar as consultas da seção 8 e registrar os resultados.
4. Confirmar `CRON_SECRET` na Vercel e o plano da hospedagem.

### Fase 1 — de 1 a 2 semanas (correções pequenas, alto impacto)

| # | Correção | Achados |
|---|---|---|
| 1 | Bloquear o checkout para parcela em análise (backend 409 + tela de "em análise") | SL-04 |
| 2 | Remover o fallback por `User-Agent` nas rotas de cron | SL-10 |
| 3 | Auditoria e confirmação no PIX e nas configurações | SL-06 |
| 4 | Responder 410 nas rotas legadas (boletos com status livre e lote, `agendar_cirurgia_data`, `/ciclo`, `DELETE datas`) | SL-07, SL-09 |
| 5 | Paginar Financeiro, Central, Relatórios e Previsões | SL-08 |
| 6 | Cooldown, chave de dedupe e log no envio em massa | SL-11 |
| 7 | Corrigir a coluna `prazo_cirurgico_dias_extras` | SL-16 |
| 8 | Allowlist do Dev Console e ordem correta na troca de senha | SL-05 |
| 9 | Inverter a trava da Conta Azul | SL-14 |
| 10 | Retirar as promessas falsas da UI | SL-15 |
| 11 | Deixar a CI verde: `paths` no tsconfig do Worker, tipo em `notificacoes-lotes`, os 2 testes, scripts no Windows e PR #228 | SL-02 |
| 12 | Corrigir o padrão de 80%, se a consulta 8.1 confirmar | SL-03 |

### Fase 2 — 30 dias (estrutural)

- Baseline do banco e migration de reconciliação (funções, triggers, `sra_internal`, buckets e RLS), com rollback da 147 (SL-01, SL-13, SL-43).
- RPC única de elegibilidade e de prazo cirúrgico (SL-17, SL-21).
- Data de pagamento correta e quitação que reconcilia o saldo (SL-18, SL-19).
- Segundo fator para a cliente e MFA para o Admin; segredos separados por finalidade (SL-12, SL-27).
- Travas de OAuth, timeouts e alertas (SL-37, SL-38, SL-42).
- CSP e canal Realtime privado (SL-30, SL-26).
- Triagem dos 30 PRs e das 226 branches.

### Fase 3 — de 60 a 90 dias (qualidade)

- Desmembrar `admin-api.ts`.
- Tokens de cor no lugar de hex, e modo escuro por tokens em vez de regex.
- Acessibilidade (SL-35).
- Trocar polling por realtime (SL-34).
- Remover o legado Next, Netlify e código morto.
- Testes SQL na CI.

---

## 10. O que não foi verificado

- O estado real do banco de produção: RLS, grants, triggers, `pg_cron`, `sra_internal` e o `max_rows` do PostgREST. O snapshot `qa/isolado` é de 28/09 e de outro projeto.
- O app do Dev Console, que está em outro repositório. Seu RBAC, cofre e `dev_audit_logs` foram apenas inferidos pelo teste J12.
- Variáveis de ambiente e plano da Vercel, configuração do Realtime e do Auth, e branch protection.
- Comportamento real no navegador, no Android e no iOS: não houve teste manual de interface.
- Webhooks de bancos (BRB, BB, Santander, Sicredi e Efí), que não existem. Estão corretamente sinalizados como "planejado".
- Comissões.
