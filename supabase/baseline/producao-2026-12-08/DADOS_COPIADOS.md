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
