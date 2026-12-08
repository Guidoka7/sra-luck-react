# Cópia dos dados do banco antigo para o novo (08/12/2026)

- Origem: `sbohknqapprimtspczio` (só leitura). Destino: `fihtignyuljdqzcdwkgu` (sra-luck-app).
- Método: `postgres_fdw` temporário no banco novo (servidor `banco_antigo`, criado pelo usuário com a senha
  do banco antigo no editor SQL), cópia numa única transação com `session_replication_role = replica`
  (sem disparar gatilhos), `truncate` antes (pode repetir na virada) e sequências acertadas depois.
- Copiado: 89 tabelas (public + auth.users/identities/mfa_factors), 8.522 linhas, contagem igual tabela a tabela.
- Arquivos: 658 objetos (boletos-clientes 653, clientes-perfil 3, clube-vouchers 2; ~62 MB) pela API de
  Storage, com chaves secretas injetadas pelo proxy do ambiente. Contagem igual no destino.
- Depois da cópia, o servidor `banco_antigo`, o user mapping (com a senha) e os esquemas `antigo_*` foram apagados.
- Não copiado: sessões de login (todos entram de novo), crons continuam desligados.
- Atenção: `integracoes_credenciais` foi cifrado com o CLIENTE_SESSION_SECRET antigo — reconectar RD,
  Conta Azul e Mercado Pago no app novo. `web_push_subscriptions` usam as chaves VAPID antigas — reativar.
- Na virada: repetir o mesmo procedimento (recriar `banco_antigo`, copiar, conferir, apagar a ligação).

## Atualizações de banco que faltavam no antigo (aplicadas no novo em 08/12/2026)

O banco antigo estava atrás do código da `main`: o app novo falhava com `boletos_ativas`/`boletos_todos`
inexistentes e funções de agendamento ausentes. Aplicadas no banco novo, nesta ordem, numa única transação:
019, 124, 126, 127, 141, 142, 143, 145, 146, 147, 148, 149, 150, `20261019135759_cliente_fechamento_contrato_crm_admin`,
151, 152, 153 (sem as linhas `begin;`/`commit;`). Rotinas do pg_cron continuam todas desligadas (incluindo a nova
`cron-limpar-historico`). Depois: `notify pgrst, 'reload schema'`; nenhuma função SECURITY DEFINER executável por `anon`.

**Na virada:** depois de repetir a cópia dos dados, reaplicar estas atualizações (algumas ajustam dados, ex.: 146–150).

Pendência de código (não é do banco): `worker/admin-relatorios.ts` lê `agendamentos.prazo_cirurgico_dias_extras`,
coluna que não existe em nenhuma migração; a coluna real é `agenda_cirurgica_prazo_ajuste_dias`. Quebra o painel de Relatórios.

## Virada (08/12/2026)

- Conferido pela API (só leitura) que o banco antigo não teve alterações depois da cópia (última alteração em
  clientes/boletos/agendamentos/colaboradores de set–out/2026; última notificação 08/12 11:31, já copiada). Sem nova cópia.
- Teste do caminho banco → app: `integracoes_disparar_sync()` respondeu 200 em https://sra-luck-react-ruby.vercel.app
  (RD falha só porque a integração precisa ser reconectada).
- Ligadas as 9 rotinas do pg_cron no banco novo.
- Pendências de código (repositório publicado pela Vercel nova): URL do app Android/FCM ainda aponta para
  `sra-luck-react-tan.vercel.app` (`mobile/capacitor.config.ts`, `src/lib/nativeNotifications.ts`,
  `.github/workflows/android-capacitor-qa.yml`); coluna errada no painel de Relatórios.
