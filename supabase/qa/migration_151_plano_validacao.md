# Validação controlada — horários de assinatura dos termos (migration 151)

## Escopo e ambiente

- Branch de código: `develop`. A branch `main` e o app publicado não fazem parte desta migração.
- Banco alvo posterior: Supabase `sra-luck-production` (`xkoewdrblitvzxqpnvfk`).
- QA: **branch isolada desse projeto**, sem dados de clientes reais. A criação requer confirmação específica de custo por hora no Supabase. Não utilizar `junto-app` como substituto do schema da Sra. Luck.
- Não vincular um preview com dados reais de produção a testes de escrita.
- Migration: `supabase/migration_151_horarios_termos_por_data.sql`.
- Testes transacionais: `supabase/qa/migration_151_validacao_transacional.sql`, apenas QA.
- Operação e teste devem ser feitos no projeto correto; PR, build READY ou SQL aplicado isoladamente não comprovam funcionamento ponta a ponta.

## Verificação pré-migração (leitura, produção)

Em 21/10/2026 foram observados:
- Coluna `datas.horarios_liberados` ausente.
- Treze datas futuras abertas, uma delas com `vagas_totais=18` sem reservas.
- Nenhuma colisão de reserva por data e horário.
- Funções `agendar_data` e `remarcar_agendamento_termos` ainda não reconhecem 12:30; aceitam horários vespertinos.
- Três reservas realizadas em horários históricos (incluindo tarde). Não modificar esse histórico.

## Testes obrigatórios em QA antes de produção

1. Criar branch QA isolada. Aplicar migration 151 apenas nessa branch.
2. Confirmar coluna criada, domínio de 8 horários de 09:00 a 12:30, índices, triggers e permissões. Conferir que `datas_liberacao_financeira` e o agendamento cirúrgico permanecem iguais.
3. Executar o SQL transacional de testes; ele precisa concluir sem erros e reverter os registros fictícios.
4. Testar por duas sessões concorrentes: duas tentativas para mesmo horário; exatamente uma deve vencer. Não aceitar 14:00 nem horário fechado. Confirmar que horário ocupado não pode ser removido no Admin.
5. Testar com abertura por dia: data fechada, data aberta com 1 slot, data com vários slots, alteração de horários e redução de capacidade.
6. Testar UI do Admin e app usando **ambos apontando para QA**. A cliente deve selecionar apenas slots autorizados; ausência seguida de autorização permite reagendar; reagendamento pela equipe não libera calendário no app.
7. Simular em QA uma data legada com 18 vagas e zero reservas: a migração deve limitar a capacidade a 8, mantendo as demais datas e todos os agendamentos intactos.
8. Verificar autenticação/RBAC; a cliente não deve alterar vagas, a equipe sem autorização não deve conseguir abrir slots.
9. Executar verificações de segurança do Supabase. Confirmar ausência de erro de schema no Worker e resposta da disponibilidade.
10. Registrar evidências: IDs de execução, logs SQL, comparação de contagens antes/depois, capturas do Admin e cliente, resultado de dois acessos concorrentes. Marcar aprovado somente com os dez itens demonstrados.

## Go/no-go produção

**GO somente se** os testes de QA forem comprovados, existir backup/restauração verificado, houver janela operacional aprovada, a migração foi revisada e as variáveis do Preview forem conferidas.

**NO-GO** se houver erro em trigger, RPC, reserva ou disponibilidade; se alguma data com capacidade superior a 8 tiver mais de 8 reservas; se houver conflito de schema entre QA e produção; ou se não houver garantia de backup.

## Aplicação autorizada, condicionada à comprovação

1. Capturar contagens/snapshots de `datas`, `agendamentos`, funções e logs; comprovar backup antes.
2. Aplicar migration 151 apenas em `xkoewdrblitvzxqpnvfk`, usando `apply_migration`.
3. Conferir pós-migração: presença da coluna, limites horários, integridade de todos os agendamentos históricos, capacidade da data de 18 ajustada a 8, disponibilidade de dias futuros, e regressões nas RPCs.
4. Verificar transações reais **sem criar agendamento fictício em produção**: leitura dos horários no Admin e app, testes não destrutivos e QA prévio das escritas. Nunca desabilitar gatilhos no projeto produtivo para validar.
5. Encerrar com evidências do ambiente, não só status do deploy.

## Observações

A coluna de horários foi projetada para preservar os dias abertos preexistentes, com 8 opções padrão, até que a equipe configure janelas mais restritas em cada dia. A quantidade de vagas totais não equivale a slots livres: a reserva precisa atender **ambas** as capacidades.

A migration inclui ALTER TABLE, substituição controlada da lista de horários de duas RPCs, validação na base, proteção de concorrência e triggers para impedir despublicação de horário ocupado.
