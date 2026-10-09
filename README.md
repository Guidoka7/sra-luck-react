# Sra. Luck — Plataforma de crédito e jornada cirúrgica

`sra-luck-react` é o produto oficial em evolução da Sra. Luck.

A Sra. Luck atua como **facilitadora/intermediadora financeira** para clientes que contratam uma carta/crédito destinada a cirurgia programada. O sistema não deve ser modelado como software de clínica.

## Arquitetura alvo

- **React + Vite** — frontend SPA;
- **Cloudflare Workers** — backend/API, autenticação, regras protegidas e integrações;
- **Supabase** — PostgreSQL, Storage, Realtime, RPCs e persistência;
- **Vercel Preview** — validação rápida de interface por branch/commit;
- **GitHub Actions** — CI e validações.

**Onde roda hoje (conferido em 09/10/2026):** a produção não usa a Cloudflare para o backend. O mesmo código de `worker/` é publicado como Vercel Function (`api/index.ts` → `server/vercel-handler.ts`), e os agendadores do banco chamam `https://sra-luck-react-tan.vercel.app`. O `wrangler.jsonc` continua no repositório, mas não é o caminho de produção. A escolha da plataforma definitiva está pendente com a empresa.

O repositório `Guidoka7/sra-luck-pwa`, branch `main`, é a **baseline funcional histórica**. Ele deve ser consultado para preservar comportamentos aprovados enquanto o React reconstrói e evolui o produto.

## Documentação obrigatória para IA/engenharia

Antes de uma alteração relevante, ler:

1. [`AGENTS.md`](./AGENTS.md) — contrato de engenharia e regras para IA;
2. [`docs/BUSINESS-RULES.md`](./docs/BUSINESS-RULES.md) — fonte de verdade das regras atuais;
3. [`docs/PWA-FUNCTIONAL-BASELINE.md`](./docs/PWA-FUNCTIONAL-BASELINE.md) — o que o sistema anterior já faz e deve ser preservado/evoluído;
4. [`docs/FLOWS.md`](./docs/FLOWS.md) — fluxos operacionais ponta a ponta;
5. [`docs/AI-CODEMAP.md`](./docs/AI-CODEMAP.md) — onde localizar cada domínio no código;
6. [`docs/MIGRATION-MAP.md`](./docs/MIGRATION-MAP.md) — mapa PWA → React/Worker;
7. [`docs/EVOLUTION-ROADMAP.md`](./docs/EVOLUTION-ROADMAP.md) — sequência de evolução até MVP;
8. [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — estado arquitetural e riscos conhecidos.

## Princípio de evolução

O projeto não é uma reescrita cega.

```text
PWA funcional
    ↓
entender comportamento e dependências
    ↓
reconstruir em React + Worker
    ↓
validar equivalência
    ↓
aplicar evolução aprovada
    ↓
validar + Preview
    ↓
remover legado somente quando seguro
```

Design, backend, fluxos e regras devem permanecer **maleáveis e fáceis de editar**. Políticas operacionais que podem mudar não devem ficar espalhadas como hardcode.

## Regras críticas já definidas

- Receita da Sra. Luck = **taxa administrativa** embutida nas parcelas.
- Percentual operacional = **parcelas pagas ÷ total de parcelas**, não valor pago ÷ contrato.
- O app da cliente preserva como referência as experiências **Minha Agenda** e **Meus Boletos** do PWA.
- Light/dark mode, configurações e notificações são capacidades permanentes, não descartáveis em redesign.
- Liberação da agenda cirúrgica (regra V46, vigente desde 23/09/2026 — `docs/BUSINESS-RULES.md` §12): a contagem só começa quando existem **termos assinados e quitação confirmada** (nenhum dos dois isoladamente). A agenda é liberada em até **5 dias úteis** a partir do marco mais recente — prazo configurável em `regras_operacionais`, com extensão manual de +1/+3/+5 dias úteis e liberação antecipada pela equipe.
- Depois de liberada, a cliente só escolhe datas a partir da **data dos termos + 90 dias corridos** (`configuracoes.cirurgia_intervalo_minimo_dias`); antes disso, as datas aparecem como lotadas.
- O levantamento financeiro (Etapa C) tem prazo próprio de até 5 dias úteis; é outra regra, não confundir com a liberação.
- "Dia útil" é segunda a sexta, exceto feriados nacionais e bancários (`src/lib/diasUteis.ts`). No banco, a mesma regra entra com a migration 142; até ela ser aplicada, o prazo calculado pelo banco ainda ignora feriados. A regra intermediária de "até 90 dias corridos" como prazo de liberação (14 a 21/09/2026) foi substituída e não deve ser usada.

## Comandos principais atuais

```bash
npm ci
npm run dev
npm run lint
npm run build
npm run preview
```

O projeto deve ganhar/expandir testes automatizados como parte do hardening; não assumir que um script `npm test` exista sem conferir o `package.json` atual.

Use `npm run deploy` somente no fluxo de deploy explicitamente aprovado.

## Variáveis de ambiente

Frontend: somente variáveis públicas `VITE_*`.

Exemplo:

```text
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_GOOGLE_REVIEW_URL=
```

Segredos como `SUPABASE_SERVICE_ROLE_KEY`, `CLIENTE_SESSION_SECRET`, tokens bancários, tokens de webhook e chaves privadas ficam exclusivamente nas variáveis de ambiente do backend (hoje, as da Vercel), nunca em variáveis `VITE_*`. O build recusa variáveis `VITE_*` fora da lista revisada em `scripts/public-env-guard.cjs`.

`CLIENTE_SESSION_SECRET` é o segredo mestre do backend. Dele saem as chaves de sessão de cada público (cliente, admin e equipe, em `worker/session.ts`), a cifra das credenciais das integrações e das chaves do Web Push gravadas no banco (`worker/integrations-credenciais.ts`), o state do OAuth do RD e as chaves dos limites de tentativa. Trocar esse segredo encerra todas as sessões **e deixa ilegíveis as credenciais já gravadas**: antes da troca, planeje o recadastro (ou a recifra) delas. Para encerrar só as sessões de um público, suba a versão dele em `VERSAO_CHAVE_SESSAO` (`worker/session.ts`) e publique.

## Estrutura atual

```text
src/
  main.tsx
  pages/
  features/
  components/
  lib/
  types/
  styles/
  shims/
  app/          # ainda contém superfície herdada/legada

worker/
  index.ts
  *.ts          # handlers atuais em processo de modularização

supabase/
  ...           # migrations/schema/RPCs

docs/
  ...           # regras, arquitetura, fluxos e roadmap
```

A reorganização é incremental. Não mover ou apagar grandes blocos de legado sem provar equivalência funcional.

## Definition of Done

Uma função operacional não está pronta só porque existe na interface. Conforme aplicável, ela precisa de:

- UI real;
- validação;
- backend real;
- persistência;
- autenticação/permissão;
- tratamento de erro;
- auditoria/idempotência em fluxos críticos;
- testes adequados ao risco;
- TypeScript/lint/build verdes;
- validação em Preview quando houver impacto visual/operacional.

O objetivo é chegar a um **MVP publicável, funcional e profissional**, mantendo o projeto organizado para evolução contínua por IA e engenharia.