# Auditoria agregada de permissões — Sra. Luck (09/10/2026)

**Ambientes inspecionados sem escrita**: Supabase `xkoewdrblitvzxqpnvfk` (operacional) e `grjjatjnbcxksvftoqiv` (Dev Console).  
**Procedimento reproduzível**: `qa/security/auditar_acesso_supabase_read_only.sql`, SQL executado em ambos. Não há consulta a clientes, senhas ou segredos.

| Verificação | Operacional | Console dedicado |
|---|---:|---:|
| Tabelas `public` | 111 | 14 |
| Tabelas com RLS desativado | 0 | 0 |
| Tabelas acessíveis sem RLS | 0 | 0 |
| Tabelas com RLS, sem política | 110 | 14 |
| Tabelas com grants de SELECT para público/autenticado (RLS ligado) | 10 | 0 |
| Funções `SECURITY DEFINER` (public + sra_internal) | 72 | 1 |
| Funções `SECURITY DEFINER` executáveis diretamente por `anon`/`authenticated` | 0 | 0 |
| Views acessíveis sem `security_invoker` | 0 | 0 |
| Buckets Storage | 4 | 0 |
| Buckets Storage públicos | 0 | 0 |
| Policies SQL em `storage.objects` | 0 | 0 |

**Interpretação:** RLS ligado sem políticas impede acesso às linhas pelas roles sujeitas a RLS. É uma configuração de isolamento **deliberadamente restritiva**, não prova de bug; adicionar uma política permissiva por conta própria poderia expor contratos, cobranças e dados pessoais. Os 10 grants de SELECT em produção não contornam RLS. Uma política pública existente permite ler o marcador mínimo `agenda_sync_state` (colunas `tipo`, `versao`, `updated_at`), sem dados pessoais; isso requer confirmação dos consumidores e escopo para conclusão integral.

**Supabase Security Advisor**: em produção relatou `rls_enabled_no_policy` (115 avisos `INFO`, podendo incluir outras espécies de objetos) e `auth_leaked_password_protection` (`WARN`). Esta última envolve configurações de proteção de senhas no Supabase Auth, não é automaticamente corrigida via SQL sem avaliar impacto, plano e métodos de login atuais.

**Lacunas para fechar itens #08/#09 do checklist:**
1. Verificar grants/policies de cada tabela acessível com usuários de teste de diferentes papéis, não apenas metadados;
2. Validar endpoints do Worker (RBAC/IDOR), autenticação por CPF e data de nascimento, rate limits e permissões administrativas;
3. Conferir URLs assinadas, regras de Storage e escopo de buckets por fluxo; nenhum bucket é público, mas acessos `service_role` precisam de auditoria;
4. Confirmar políticas de acesso ao banco do Console após a separação lógica/retomada da base dedicada;
5. Habilitar a proteção de senhas vazadas no Auth apenas se compatível e aprovado, sem trocar configurações de login às cegas;
6. Documentar teste prático com usuários de diferentes papéis, SQL de RBAC e E2E de cobrança, sem dados pessoais nos logs.

**Status:** achados quantitativos reproduzidos em duas bases; **nenhuma conclusão ampla do checklist**, nenhuma alteração em RLS/grants/Auth/Storage.
