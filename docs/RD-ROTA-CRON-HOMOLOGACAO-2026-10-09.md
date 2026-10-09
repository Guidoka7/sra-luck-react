# Homologação — despacho isolado RD Station

**Situação de 09/10/2026:** proposta técnica preparada; **não aplicada em produção**. Não executar patch sem backup/restore, janela e aceite da carga.

## Falha comprovada

No banco de produção `xkoewdrblitvzxqpnvfk`, `public.integracoes_disparar_continuacao_crm()` roda via `pg_cron` a cada 15 minutos, mas despacha para a rota **geral** `/api/cron/integracoes`. Essa rota compartilha a política de **2 chamadas/dia**. O endpoint específico `/api/cron/integracoes/crm` possui **24 chamadas/dia**, intervalo mínimo de **120 segundos**, e aceita `POST` autenticado na API React.

A confirmação reproduzível está em `qa/rd/verificar_destino_dispatch_crm_read_only.sql`, executada na produção com resultado `uses_generic_endpoint=true`, `uses_dedicated_crm_endpoint=false`. O catálogo RD tem 15 funis; o espelho está incompleto. A importação comercial, com 9 funis selecionados, **não deve ser expandida automaticamente**.

### Mudança proposta

`qa/rd/proposta_correcao_dispatch_crm_NAO_APLICAR.sql` preserva ativação da importação, status do provedor, checagem do scheduler, chamada da fila e proteção `SECURITY DEFINER` do código instalado. Corrige **dois pontos** da função: (1) despacha para `/api/cron/integracoes/crm`, rota com política própria; e (2) usa a função **já existente** `public.integracoes_crm_ha_trabalho()` como guarda, que considera tanto o andamento da importação quanto a varredura de contagens e origem. Antes, quando o pré-cadastro terminava, a função podia parar de despachar mesmo com o espelho ainda incompleto. Não cria novos jobs nem altera `daily_limit`/`min_interval_seconds`. Pré-condições SQL interrompem a transação se o código da função divergir; pós-condições verificam rota, nova guarda e ausência de execução por `anon`/`authenticated`.

### Bloqueio contra alterações imprevistas (pré-condição exata)

A consulta somente leitura de 09/10 retornou hash PostgreSQL MD5 da definição SQL atualmente instalada `43edcbc71833bc1b7c473d43202d6fbd`. O patch exige esse **mesmo hash** antes de substituir a função; se outra pessoa aplicar migration ou editar a função, a transação é abortada sem alterações. O MD5 aqui serve apenas como comparação de versões de DDL, **não** como mecanismo criptográfico de segurança para credenciais. Conferir o hash de novo imediatamente antes da janela; qualquer divergência exige revisão, **não atualização cega** do hash.

O rollback proposto repõe **o comportamento anterior** e suas guardas, mas não se deve presumir que seu texto seja byte a byte idêntico ao `pg_get_functiondef` original. Antes de aplicar em ambiente real, guardar a definição efetiva em backup privado e testar retorno da função, grants, chamadas e efeitos no clone.

**Não é um arquivo de migration oficial.** Gerar migration com `supabase migration new` em uma estação com Supabase CLI atualizado, depois de revisar `supabase migration new --help` e de homologar a definição atual. Não misturar com migrations preexistentes sem conciliação; há drift confirmado entre production e `supabase/migration_126_reduzir_carga_agendadores.sql`.

## Controle de carga — obrigatório

Os limites **já existem** no banco, mas trocar o endpoint e permitir continuação do espelho incompleto farão a rotina usar outra política. Isso pode aumentar a frequência efetiva e o volume do RD. Antes da aprovação:

1. Coletar baseline durante período representativo: CPU/uso do Supabase, tamanho do banco, número de requisições de RD, duração por rodada, quotas da API e logs de erro. Nenhum desses números foi homologado como orçamento nesta auditoria.
2. Testar no clone com RD mockado ou em integração homologada, jamais com clientes reais. Simular vários ciclos e medir concorrência e retomada do cursor.
3. Confirmar que a política do CRM `daily_limit=24` e `min_interval_seconds=120` é aceitável para os recursos disponíveis. Esse limite é **teto, não recomendação de 24 execuções diárias**. Se necessário, propor um orçamento conservador em mudança separada, aprovada pelo responsável.
4. Testar que não há sobreposição de chamadas concorrentes e que `sra_internal.scheduler_requests` registra a rota **CRM** apenas após despacho de fato.
5. Validar que o endpoint `POST /api/cron/integracoes/crm` está acessível no **release correto** na Vercel `juntoapp`; confirmar cabeçalho de autenticação e respostas HTTP agregadas, sem expor segredos.
6. Executar varredura piloto e acompanhar `crm_contagens`, `crm_rd_negociacoes` e `crm_rd_contatos`. Diferenciar HTTP 200 inicial do trabalho executado em `waitUntil`: o handler responde antes de completar etapas de importação.
7. Não marcar a cobertura como concluída antes de verificar os **15 funis**, contagens e consistência de identificadores no espelho.

## Backup, release, recuperação

1. Backup consistente e cifrado de produção (incluindo dados e Storage), **restauração integral validada em ambiente isolado**, evidências de PK/FK/RLS/contagens e teste de login.
2. Capturar, em armazenamento privado, a definição efetiva pré-mudança de `public.integracoes_disparar_continuacao_crm()`, grants e política do scheduler, sem valores de Vault. Fixar checksum/versão e plano de reversão.
3. Com plano de corte aprovado, criar migration versionada e aplicar apenas ao Supabase correto. Validar por consulta `qa/rd/verificar_destino_dispatch_crm_read_only.sql`: antes `generic=true`, depois `generic=false` e `dedicated=true`, roles públicas continuam sem `EXECUTE`.
4. Observar 1–2 ciclos sob orçamento durante janela de teste, sem esperar que `pg_cron succeeded` prove HTTP/espelho; confrontar `scheduler_requests`, resposta HTTP e contagens de varredura.
5. **Rollback:** o arquivo `qa/rd/rollback_dispatch_crm_NAO_APLICAR.sql` restaura o **comportamento anterior** observado em 09/10, **somente** se reconhecer o patch novo. Para reversão exata de código, preservar antes o `pg_get_functiondef` original em arquivo privado, incluindo proprietário e ACL. Exige validar em clone e guardar também a definição capturada imediatamente antes do release, que pode diferir da observada. O rollback retorna temporariamente ao comportamento antigo de rota genérica/guarda restrita, logo não resolve a cobertura do espelho. Não tocar em `novas_vendas`, clientes ou limpeza do espelho. Se o endpoint dedicado demonstrar risco imediato, pausar controladamente **somente** a continuação CRM com autorização operacional, registrar incidentes e revisar qual rollback é menos arriscado.
6. Reverter qualquer ajuste na política de rate-limit somente conforme seu próprio plano de mudança. Revisar eventuais despachos já emitidos antes de reiniciar.

## Critérios de aceite

- [ ] Backup + restauração de teste documentados
- [ ] Teste estático CI aprovado e preflight em clone
- [ ] Política de chamadas/tempo/custo revisada e autorizada
- [ ] Migration e rollback versionados pela equipe
- [ ] Publicação Vercel do backend correto e autenticação do cron verificada
- [ ] Query mostra apenas rota CRM na função, sem grants públicos
- [ ] Um ciclo real ou homologado registrou despacho e concluiu progresso de forma verificável
- [ ] Cobertura por funil e inconsistências revisadas; filtros de pré-cadastro permanecem 9
- [ ] Resultado acompanhado sem sobrecarga do plano e sem duplicar vendas

**Nenhum aceite marcado como concluído somente com o PR.**
