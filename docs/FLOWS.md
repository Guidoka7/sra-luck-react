# Fluxos operacionais — Sra. Luck

Este arquivo resume os fluxos que devem orientar frontend, Worker e banco. Ele complementa `BUSINESS-RULES.md`.

## 1. Venda → contrato → parcelas

```text
RD Station / origem comercial
        ↓
Venda/negócio identificado
        ↓
Cliente/contrato criado ou atualizado
        ↓
Conferência interna
        ↓
Modalidade + valor base + taxa administrativa
        ↓
Quantidade de parcelas + política vigente
        ↓
Escolha do banco/provedor
        ↓
Geração das cobranças
        ↓
Cliente passa a acompanhar no app
```

Requisitos:

- evitar duplicidade por CPF/identificador externo;
- registrar origem/campanha;
- guardar vínculo com vendedor/SDR quando aplicável;
- não misturar valor base com receita administrativa;
- gerar cobranças com identidade externa por parcela.

## 2. Parcela → pagamento → conciliação

```text
Parcela em aberto
   ├─ banco liquida → webhook → validação → paga
   ├─ cliente envia comprovante → aguardando validação → financeiro aprova/rejeita
   └─ Mercado Pago → webhook → conciliação → política de validação
```

Se houver mais de uma evidência do mesmo pagamento, consolidar na mesma parcela. Nunca duplicar baixa.

Eventos relevantes devem ficar em histórico/auditoria.

## 3. Percentual de elegibilidade

```text
parcelas pagas
      ÷
total de parcelas
      ↓
percentual operacional
      ↓
comparar com política do contrato
```

Não usar valor monetário pago para essa elegibilidade.

## 4. Percentual atingido → levantamento

```text
Percentual mínimo atingido
        ↓
Cliente vê que já pode iniciar o processo
        ↓
"Solicitar agendamento dos termos cirúrgicos"
        ↓
Solicitação registrada
        ↓
Status: levantamento financeiro em andamento
        ↓
Prazo operacional atual: até 5 dias úteis
```

O financeiro calcula saldo real e define opções permitidas.

## 5. Levantamento → forma de quitação

```text
Financeiro conclui levantamento
        ↓
Saldo restante confirmado
        ↓
Formas permitidas definidas
        ↓
Cliente visualiza opções
        ↓
Escolhe forma
        ↓
Escolhe momento:
  pagar agora
  OU
  pagar no dia dos termos
```

Opções possíveis dependem do contrato/análise:

- PIX;
- cartão;
- cheque;
- boleto para modalidade/política compatível.

## 6. Agenda dos termos

```text
Admin publica data/horário
        ↓
Cliente vê somente slots disponíveis
        ↓
Seleciona
        ↓
Confirma
        ↓
Agendamento dos termos ativo
```

Remarcação:

```text
Cliente não conseguirá cumprir a data/condição
        ↓
Solicita remarcação
        ↓
Novo slot aprovado/confirmado
        ↓
Histórico anterior preservado
```

## 7. Termos + quitação → agenda da cirurgia

```text
Dia dos termos
   ↓
Termos assinados
   +
Quitação/saldo final confirmado
   (nenhum dos dois isoladamente inicia a janela)
   ↓
Data-base = a mais recente entre os dois eventos
   ↓
Prazo: até 5 dias úteis (regra atual, BUSINESS-RULES §12)
   ↓
Agenda cirúrgica liberada
   ↓
Cliente escolhe data publicada a partir da data dos termos + 90 dias
(antes disso, todas as datas aparecem como lotadas)
   ↓
Cirurgia agendada
   ↓
Admin registra realização/conclusão
```

A regra antiga de 5 dias úteis não deve governar o novo fluxo.

### 7.1 Fluxo real implementado (Agenda V46, conferido nas funções do banco em 27/09/2026)

| Etapa (Admin → Agenda) | O que acontece | Quem age | Como avança (função) |
|---|---|---|---|
| 1 Pagando parcelas | Cliente paga o carnê até o mínimo da política | Cliente | toca "Solicitar liberação financeira" → `cliente_solicitar_liberacao_financeira` (revalida `pode_agendar`) |
| 2 Levantamento · analisar | Equipe confere contrato, define saldo final e formas permitidas (prazo 5 dias úteis) | Equipe | `/api/admin/clientes/:id/revisao-financeira` (aprovada/recusada) |
| 2 Levantamento · forma de pagamento | Cliente escolhe como quita o saldo | Cliente | app grava `solicitacoes_liberacao_financeira` (status aprovada) |
| 2 Levantamento · data | Cliente escolhe data/horário dos termos entre as datas abertas | Cliente | `agendar_data` (vagas, horário, levantamento e forma obrigatórios) |
| 3 Termos agendados | Preparar: responsável e **previsão cirúrgica** (pode ser confirmada antes do dia; valida o teto do mês) | Equipe | `agenda_definir_responsavel_termos`, `agenda_confirmar_previsao` |
| 4 Liberação · atendimento | No dia: previsão (se faltar) → comparecimento → quitação | Equipe | `agenda_registrar_comparecimento` (grava status `realizado` e termos assinados), `agenda_registrar_quitacao` (baixa as parcelas abertas) |
| 4 Liberação · ausência/sem quitação | Cancela o agendamento e devolve a vaga; a cliente volta a escolher data (levantamento e forma continuam valendo) | Cliente | mesma RPC com `false` |
| 4 Liberação · prazo | Comparecimento + quitação → prazo configurável em dias úteis (`regras_operacionais`) | Automático | cron `agenda_processar_liberacoes_v46` → `agenda_tentar_liberar_cirurgia`; manual: ajustar prazo / liberar agora |
| 4 Liberação · agenda liberada | Cliente escolhe a data da cirurgia (termos + intervalo mínimo, teto do mês, vagas) | Cliente | `agenda_reservar_cirurgia_cliente` (admin: `agenda_reservar_cirurgia`) |
| 5 Cirurgia agendada | Após a cirurgia, equipe confirma o pagamento e conclui | Equipe | `agenda_confirmar_pagamento_cirurgia` |

Bloqueios que travam clientes sem ação individual: nenhuma data de termos futura aberta com vaga (etapa 2 · data) e nenhuma data cirúrgica futura aberta com vaga (etapa 4 · agenda liberada). A tela Agenda avisa ambos.

Correção de 27/09/2026 (migration_111): o cron só procurava agendamentos `confirmado`, mas o comparecimento grava `realizado`; por isso nenhuma liberação automática havia ocorrido. O cron passa a considerar os dois status.

Mudança manual de etapa (migration_141, `agenda_mover_etapa`, rota `POST /api/admin/central/etapa/mover`): na aba Processo do drawer, a equipe volta a cliente para uma etapa anterior (bolinhas da trilha ou botões Voltar/Avançar), com motivo obrigatório e auditoria `voltou_etapa_processo`. Voltar para 4 desmarca a cirurgia; voltar para 2 cancela o agendamento dos termos e reabre o levantamento (forma de pagamento escolhida deixa de valer); voltar para 1 também apaga a solicitação de liberação. Parcelas e pagamentos não mudam. A etapa 3 depende da data dos termos (usar Reagendar). O único avanço direto é 1 → 2 (solicitação em nome da cliente, `avancou_etapa_processo`); os demais apontam para a ação real da etapa. Processo concluído não muda de etapa.

## 8. Financeiro diário

```text
Data selecionada
  ├─ Liquidados banco
  ├─ Vencidos
  ├─ Aguardando validação
  └─ Divergências
```

Cada item deve levar diretamente à ação operacional correspondente.

## 9. Conta Azul

```text
Evento financeiro interno confirmado
        ↓
Normalização
        ↓
Vínculo parcela/recebível
        ↓
Sincronização Conta Azul
        ↓
ID externo + resultado registrado
```

Falha externa não pode apagar o evento interno. Deve existir retry controlado/idempotente.

## 10. RD Station

```text
Negócio/venda no CRM
        ↓
Webhook/poll seguro
        ↓
Normalização
        ↓
Deduplicação
        ↓
Cliente + contrato + origem/campanha
        ↓
Fila/estado de conferência
```

## 11. Comissões

### Vendedora

```text
Contrato atribuído
   ↓
Primeira parcela efetivamente paga
   ↓
Evento de elegibilidade da comissão
   ↓
Comissão gerada uma única vez
```

### SDR

```text
Agendamento qualificado
   ↓
Comparecimento confirmado
   ↓
Comissão gerada
```

### Financeiro

```text
Valor vencido elegível
   ↓
Recuperação confirmada
   ↓
Aplicar faixa/regra vigente
   ↓
Comissão calculada
```

## 12. Indicação e Clube de Vantagens

```text
Cliente compartilha indicação
        ↓
Lead/venda identifica indicadora
        ↓
Condição configurada é atendida
        ↓
Crédito de pontos idempotente
        ↓
Saldo de pontos
        ↓
Resgate
        ↓
Histórico
```

## 13. Notificações

Uma notificação nasce de evento real, não da existência de uma tela.

```text
Evento de domínio
  ↓
Regra/template configurado
  ↓
Canal permitido
  ↓
Envio
  ↓
Resultado/log
```

Eventos importantes estão listados em `BUSINESS-RULES.md`.

## 14. Regra para implementação de qualquer fluxo

Cada transição importante deve responder:

- qual é o estado anterior?
- qual ação dispara a transição?
- quem pode executar?
- qual validação é obrigatória?
- qual é o novo estado?
- o que é persistido?
- qual evento/auditoria é registrado?
- há notificação?
- pode ser repetido sem duplicar efeito?
- qual tela reflete o resultado?

Se essas respostas não estiverem claras, o fluxo ainda não está pronto para implementação.