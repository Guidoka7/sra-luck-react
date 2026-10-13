# Continuação completa RD — diagnóstico e plano de homologação
Data: 13/10/2026

## Evidência em produção (somente leitura)
- A integração RD está ativa. Configuração salva possui **9 funis, cada um com etapas selecionadas**, status geral `qualquer`, frequência de importação de 1.440 min; usuários podem iniciar a sincronização manualmente.
- O usuário relata ter marcado **8 funis**, mas a configuração real inclui 9, um deles denominado "Desativado Arquivos — Veículos". **Não excluir ou importar intencionalmente o nono sem confirmar com o usuário.**
- Progresso persistido em `integracao_catalogos`:`crm_importacao_progresso` com `indice=4` (5º de 9), `lidas=1128`, `execucoes=15`, `concluidaEm=null` (passagem incompleta).
- Todas as 15 execuções recentes agendadas/manuais terminaram com `integracao_importacoes.status=concluida`, porém `totais.passada.concluida=false`. Era o status incorreto de **uma rodada**, não da importação inteira.
- Cron `integracoes-crm-continuacao` já roda `*/15 * * * *`, porém o dispatcher chama a **rota genérica** `/api/cron/integracoes`, que concorre com as demais integrações; o handler da rota dedicada `/api/cron/integracoes/crm` aguardava uma carga global de contatos antes de avançar o cursor.
- O catálogo de RD contém totalização geral por funil, **não** contagem exata da combinação de etapas escolhidas. Não exibir percentual de cobertura/aceite baseado nesses totais.

## Correções no PR
1. `worker/integrations-core.ts`: se existir passagem incompleta, continua **antes** da carga global de contatos, com cache local/espelho e limite curto, priorizando páginas e funis pendentes.
2. `supabase/migration_142_rd_continuacao_rota_dedicada.sql`: preserva o cron de 15 min, o controle de integração ativa e o dispatcher da fila RD; muda **somente** a rota de continuação para `/api/cron/integracoes/crm`. Não apaga nem reinicia o cursor.
3. `worker/crm-importacao.ts`: rodada antes do fim da última etapa fica `parcial`, só a passagem integral recebe `concluida`. Vendas existentes sem alterações verificáveis no RD, no preenchimento e no cache/proveniência não regravam `rd_snapshot` nem `updated_at`.
4. `GET /api/admin/integrations/rd-station/importacoes/progresso`: endpoint administrativo de leitura que revela a etapa real por funil, número de execuções e lidas; quando a configuração muda, invalida o progresso anterior. Não devolve dados pessoais nem inventa percentual. 
5. Testes de 8 funis/etapas, cursor, deduplicação, status parcial/final e invalidação de configurações alteradas.

## Deploy e aceite
- PR empilhado originalmente em #166, posteriormente retarget para `main` quando #166/#167 foram mesclados por outra sessão. **Só aplicar migration 142 depois do deploy da API compatível com a rota dedicada.**
- Nunca rodar uma importação completa em uma única função ou resetar o cursor para ver números maiores.
- Confirmar os oito funis pretendidos antes de disparar a continuação de produção: o nono configurado pode estar fora da seleção desejada.
- Monitorar a cada 15 min as colunas `indice`, `lidas`, `execucoes`, o status por funil, a taxa de erro/429 e o orçamento de funções Supabase/Vercel. A interrupção por limite de tempo não é erro nem conclusão.
- A deduplicação deve continuar por `rd_station_id`; se o mesmo telefone aparecer em duas negociações, prevalece a **revisão controlada de duplicidade**, nunca a criação automática de cliente.
- Negociação importada entra em **Novas Vendas → Aguardando cadastro**. Não criar automaticamente cadastro completo de cliente/financeiro sem aprovação e regras do negócio.
- Não executar reimportações em massa e não reescrever dados históricos já validados. O preenchimento retroativo de modalidade feito antes é operação separada e fica preservado.
