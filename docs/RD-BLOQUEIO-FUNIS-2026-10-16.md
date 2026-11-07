# Bloqueio definitivo de funis — integração RD Station (16/10/2026)

## Requisito operacional
Sincronizar para o cadastro da Sra. Luck **somente** as negociações de funis expressamente selecionados, com ambos os campos válidos no RD:

1. `closed_at` / **Data de fechamento** preenchida;
2. `custom_fields["tipo-de-agendamento-presencial-ou-online"]` igual a **Presencial** ou **Online**.

**NUNCA sincronizar** os funis:
- Inadimplentes: `6a8b75848c852b0025915449`
- Vendas: `6a7dbf8ba0fbb100297edb76`

Proibição aplicada mesmo com data/modalidade, webhook, reprocessamento ou tentativa de marcar os funis no painel. `todosFunis` não permite uma consulta genérica no modo de Data de fechamento. RD Station permanece **somente leitura**: jamais escrever dados no CRM.

## Correção operacional já executada
No Supabase da Sra. Luck, exclusivamente as configurações técnicas `integracoes_config` e o checkpoint `integracao_catalogos.crm_importacao_progresso` foram ajustados atomicamente:
- Seleção ativa com **13 funis**, sem Inadimplentes/Vendas, versão **55**.
- `status=data_fechamento`, `ativo=true`, `todosFunis=false`, frequência de 1.440 minutos mantidos.
- Passada concluída em `2026-10-16T05:45:18.162Z` com zero erros; assinatura compatibilizada com o subconjunto de 13 funis, cursor completo ajustado de 31 para 27 segmentos, sem reler o histórico.
- Novas leituras continuam **incrementais**; a seleção foi **reduzida**, não ampliada. Nunca reprocessar nem duplicar registros conhecidos só porque os dois funis foram retirados.
- **NENHUMA** linha de `novas_vendas`, `clientes` ou do RD foi excluída ou editada. Registros históricos anteriormente importados dos funis proibidos permanecem inalterados e requerem decisão explícita separada para eventual tratamento.

## Defesa no código
- `worker/crm-fechamento.ts`: bloqueio por ID antes de avaliar preenchimento e remoção de segmentos proibidos.
- `worker/crm-importacao.ts`: filtro comum à importação, reprocessamento e webhook; webhook excluído não busca contato nem cria venda.
- `worker/rd-webhook-fila.ts`: protege inclusive eventos de exclusão para vendas já existentes, sem modificar registros locais de funis proibidos.
- `worker/integracoes-registro.ts`: impede que a configuração reintroduza qualquer um dos dois IDs.
- `worker/crm-fechamento.test.ts`: cobertura dos critérios e dois funis.

## Critérios de aceite
1. Verificar testes TypeScript, Vitest e build; não declarar deploy sem Vercel/Netlify READY.
2. Confirmar 13 funis ativos sem bloqueados e assinatura do checkpoint concordante.
3. Confirmar que GETs do RD usam filtros de fechamento/modalidade e jamais operações de escrita.
4. Verificar que evento webhook/remoção dos funis proibidos não altera o cadastro local.
5. Conferir a **próxima execução** real da sincronização e verificar ausência de novas vendas de Inadimplentes/Vendas; registros antigos não provam que o filtro falhou novamente.
