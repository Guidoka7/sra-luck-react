-- Estrutura do banco de produção do app Sra. Luck (projeto antigo sbohknqapprimtspczio), lida do catálogo em 08/12/2026.
-- Só estrutura, nenhum dado. Ordem de aplicação: 00 → 05. Esquemas, tipos e tabelas (só colunas; padrões, chaves e índices ficam no 04).

set search_path = public, extensions;

create schema if not exists sra_internal;
create type public.cargo_colaborador as enum ('vendedora', 'sdr', 'financeiro', 'administrativo', 'gestao');
create type public.forma_custeio_restante as enum ('cartao', 'pix', 'cheques', 'boleto_100');
create type public.metodo_conciliacao_pagamento as enum ('boleto', 'pix', 'outro');
create type public.status_agendamento as enum ('confirmado', 'cancelado', 'realizado');
create type public.status_boleto as enum ('nao_pago', 'pago', 'pendente_confirmacao', 'rejeitado');
create type public.status_carne as enum ('ativo', 'concluido');
create type public.status_cirurgia as enum ('nao_agendada', 'agendada', 'realizada', 'cancelada');
create type public.status_conciliacao_pagamento as enum ('pendente', 'conciliado', 'nao_identificado', 'divergencia', 'ignorado');
create type public.status_contrato_cliente as enum ('ativo', 'inadimplente', 'suspenso', 'negativado', 'cancelado');
create type public.status_data as enum ('disponivel', 'bloqueado');
create type public.status_financeiro as enum ('pago', 'a_pagar', 'parcial');
create type public.status_importacao_boleto as enum ('processando', 'aguardando_vinculacao', 'aguardando_confirmacao', 'vinculado', 'erro');
create type public.status_nova_venda as enum ('aguardando_cadastro', 'aguardando_boletos', 'financeiro_concluido');
create type public.status_revisao_financeira as enum ('pendente', 'aprovada', 'recusada');
create type public.status_solicitacao_liberacao as enum ('pendente', 'em_analise', 'aprovada', 'recusada');
create table public.agenda_sync_state (
  tipo text not null,
  versao bigint not null,
  updated_at timestamp with time zone not null
);
create table public.agendamentos (
  id uuid not null,
  cliente_id uuid not null,
  data_id uuid not null,
  valor_contrato numeric(12,2) not null,
  status status_agendamento not null,
  observacoes_internas text,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null,
  previsao_liberacao_financeira date,
  horario_termos time without time zone,
  termos_assinados_em timestamp with time zone,
  sdr_id uuid,
  comparecimento_status text,
  comparecimento_em timestamp with time zone,
  comparecimento_registrado_por uuid,
  data_cirurgia date,
  previsao_cirurgia date,
  previsao_cirurgia_confirmada_em timestamp with time zone,
  previsao_cirurgia_confirmada_por text,
  quitacao_status text not null,
  quitacao_em timestamp with time zone,
  quitacao_metodo text,
  agenda_cirurgica_liberada_em timestamp with time zone,
  horario_cirurgia time without time zone,
  cirurgia_escolhida_em timestamp with time zone,
  termos_responsavel text,
  agenda_cirurgica_liberada_manualmente boolean not null,
  agenda_cirurgica_liberada_por text,
  agenda_cirurgica_prazo_ajuste_dias integer not null,
  pagamento_cirurgia_confirmado_em timestamp with time zone,
  pagamento_cirurgia_confirmado_por text,
  processo_concluido_em timestamp with time zone,
  valor_contrato_comprometido numeric(12,2)
);
create table public.bi_batches (
  id uuid not null,
  run_id uuid not null,
  version integer not null,
  payload_hash text not null,
  result jsonb not null,
  received_at timestamp with time zone not null
);
create table public.bi_ingestion_issues (
  source_id uuid not null,
  entity text not null,
  external_id text not null,
  code text not null,
  details jsonb not null,
  incoming_data jsonb not null,
  first_seen_at timestamp with time zone not null,
  last_seen_at timestamp with time zone not null
);
create table public.bi_mapping_versions (
  source_id uuid not null,
  version integer not null,
  mapping jsonb not null,
  actor text not null,
  created_at timestamp with time zone not null
);
create table public.bi_record_versions (
  id bigint generated always as identity not null,
  source_id uuid not null,
  entity text not null,
  external_id text not null,
  data jsonb not null,
  payload_hash text not null,
  source_updated_at timestamp with time zone,
  mapping_version integer not null,
  observed_at timestamp with time zone not null,
  run_id uuid not null
);
create table public.bi_records (
  source_id uuid not null,
  entity text not null,
  external_id text not null,
  data jsonb not null,
  payload_hash text not null,
  source_updated_at timestamp with time zone,
  mapping_version integer not null,
  observed_at timestamp with time zone not null,
  last_run_id uuid not null
);
create table public.bi_runs (
  id uuid not null,
  source_id uuid not null,
  mode text not null,
  status text not null,
  checkpoint jsonb not null,
  version integer not null,
  mapping_version integer not null,
  mapping jsonb not null,
  lease_owner uuid,
  lease_until timestamp with time zone,
  next_attempt_at timestamp with time zone,
  failures integer not null,
  last_error text,
  error_details jsonb,
  received bigint not null,
  quarantined bigint not null,
  started_by text not null,
  started_at timestamp with time zone not null,
  updated_at timestamp with time zone not null,
  finished_at timestamp with time zone
);
create table public.bi_sources (
  id uuid not null,
  provider text not null,
  active boolean not null,
  mapping_version integer not null,
  mapping jsonb not null,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null
);
create table public.boletos (
  id uuid not null,
  cliente_id uuid not null,
  numero_parcela integer not null,
  total_parcelas integer not null,
  valor numeric(12,2) not null,
  data_vencimento date,
  status status_boleto not null,
  comprovante_url text,
  data_pagamento date,
  observacoes text,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null,
  boleto_url text,
  suspensa boolean not null,
  suspensa_em timestamp with time zone,
  suspensa_por text,
  carne_id uuid,
  instituicao_financeira text,
  identificador_externo text,
  origem_boleto text not null,
  comprovante_enviado_em timestamp with time zone
);
create table public.boletos_corrompidos_9001_backup (
  id uuid,
  cliente_id uuid,
  numero_parcela integer,
  total_parcelas integer,
  valor numeric(12,2),
  data_vencimento date,
  status status_boleto,
  comprovante_url text,
  data_pagamento date,
  observacoes text,
  created_at timestamp with time zone,
  updated_at timestamp with time zone,
  boleto_url text,
  suspensa boolean,
  suspensa_em timestamp with time zone,
  suspensa_por text,
  arquivado_em timestamp with time zone,
  motivo text
);
create table public.carne_importacoes (
  id uuid not null,
  cliente_id uuid not null,
  chave_idempotencia text not null,
  arquivo_sha256 text not null,
  arquivo_nome text,
  arquivo_tipo text not null,
  arquivo_tamanho bigint,
  paginas integer,
  tipo_documento text,
  parser text,
  layout_fingerprint text,
  banco text,
  confianca_documento numeric(5,4),
  nivel_confianca text,
  alertas text[] not null,
  metricas jsonb not null,
  itens jsonb not null,
  resultado jsonb not null,
  status text not null,
  cpf_divergente_confirmado boolean not null,
  criado_por text not null,
  created_at timestamp with time zone not null
);
create table public.carnes (
  id uuid not null,
  cliente_id uuid not null,
  instituicao_financeira text not null,
  identificador_externo text not null,
  data_geracao date not null,
  quantidade_parcelas integer not null,
  valor_parcela numeric(12,2) not null,
  valor_total numeric(12,2) not null,
  status status_carne not null,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null
);
create table public.cliente_app_devices (
  id uuid not null,
  cliente_id uuid not null,
  device_key text not null,
  device_type text not null,
  display_mode text not null,
  is_pwa_installed boolean not null,
  notification_permission text not null,
  push_active boolean not null,
  user_agent text,
  first_access_at timestamp with time zone not null,
  last_access_at timestamp with time zone not null,
  pwa_installed_at timestamp with time zone,
  notifications_activated_at timestamp with time zone,
  updated_at timestamp with time zone not null
);
create table public.cliente_pontos (
  cliente_id uuid not null,
  saldo integer not null,
  updated_at timestamp with time zone not null
);
create table public.cliente_pontos_eventos (
  id uuid not null,
  cliente_id uuid not null,
  tipo text not null,
  pontos integer not null,
  referencia text,
  metadata jsonb not null,
  created_at timestamp with time zone not null
);
create table public.clientes (
  id uuid not null,
  nome_completo text,
  cpf text,
  data_nascimento date,
  telefone text,
  email text,
  procedimento text,
  medico text,
  hospital text,
  consultora text,
  valor_contrato numeric(12,2),
  status_cirurgia status_cirurgia not null,
  status_financeiro status_financeiro not null,
  ativo boolean not null,
  observacoes_internas text,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null,
  taxa_administrativa_percentual numeric(5,2) not null,
  custo_total numeric(12,2) generated always as (round((valor_contrato * ((1)::numeric + (taxa_administrativa_percentual / (100)::numeric))), 2)) stored,
  quantidade_parcelas integer,
  status_revisao_financeira status_revisao_financeira,
  data_atingiu_percentual timestamp with time zone,
  observacao_revisao_financeira text,
  financeiro_saldo_restante numeric(12,2),
  financeiro_taxa_cartao numeric(12,2) not null,
  financeiro_total_com_taxa numeric(12,2),
  financeiro_formas_custeio text[],
  financeiro_confirmado_em timestamp with time zone,
  custeio_confirmado_em timestamp with time zone,
  vendedora_id uuid,
  status_contrato status_contrato_cliente not null,
  suspenso_desde date,
  suspenso_ate date,
  suspensao_motivo text,
  foto_perfil_path text,
  valor_total_plano numeric(12,2),
  valor_parcela_plano numeric(12,2),
  inicio_plano date,
  forma_pagamento_plano text,
  instituicao_pagamento text,
  dia_cobranca smallint,
  status_plano text,
  origem_venda text,
  banco text,
  percentual_minimo_agendar numeric(5,2),
  acesso_app_liberado boolean not null,
  acesso_app_liberado_em timestamp with time zone,
  origem_cadastro text not null,
  crm_importado_em timestamp with time zone,
  crm_ultimo_recebido_em timestamp with time zone,
  financeiro_valor_total_calculado numeric(12,2),
  financeiro_saldo_calculado numeric(12,2),
  financeiro_levantamento_confirmado_por text,
  liberacao_financeira_solicitada_em timestamp with time zone,
  arquivado_em timestamp with time zone,
  arquivado_por text
);
create table public.clube_beneficios_cliente (
  id uuid not null,
  cliente_id uuid not null,
  beneficio_key text not null,
  status text not null,
  origem text not null,
  referencia_id uuid,
  observacao text,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null,
  solicitado_em timestamp with time zone,
  arquivo_path text,
  arquivo_mime text,
  arquivo_anexado_em timestamp with time zone,
  arquivo_anexado_por text
);
create table public.clube_campanhas (
  id uuid not null,
  chave text,
  tipo text not null,
  titulo text not null,
  descricao text,
  recompensa_texto text,
  ativo boolean not null,
  ordem integer not null,
  excluido_em timestamp with time zone,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null
);
create table public.clube_config (
  id integer not null,
  pontos_primeira_parcela integer not null,
  voucher_primeira_parcela_ativo boolean not null,
  voucher_primeira_parcela_titulo text not null,
  updated_at timestamp with time zone not null,
  pontos_parcela_em_dia integer not null,
  pontos_indicacao_venda integer not null
);
create table public.clube_recompensas (
  id uuid not null,
  titulo text not null,
  descricao text,
  categoria text,
  pontos integer not null,
  estoque integer,
  ativo boolean not null,
  imagem_url text,
  ordem integer not null,
  icone_key text,
  instrucoes_pos_resgate text,
  created_at timestamp with time zone not null,
  excluido_em timestamp with time zone,
  imagem_path text
);
create table public.clube_resgates (
  id uuid not null,
  cliente_id uuid not null,
  recompensa_id uuid not null,
  pontos integer not null,
  status text not null,
  idempotency_key text,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null
);
create table public.colaborador_vinculos_externos (
  id uuid not null,
  provedor text not null,
  id_externo text not null,
  colaborador_id uuid not null,
  criado_por text not null,
  created_at timestamp with time zone not null
);
create table public.colaboradores (
  id uuid not null,
  auth_user_id uuid not null,
  nome text not null,
  email text not null,
  cargo cargo_colaborador not null,
  ativo boolean not null,
  permissoes text[] not null,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null
);
create table public.comissao_eventos (
  id uuid not null,
  colaborador_id uuid not null,
  regra_id uuid,
  referencia_tipo text,
  referencia_id text,
  base_calculo numeric(14,2),
  valor_comissao numeric(14,2) not null,
  status text not null,
  competencia date not null,
  metadata jsonb not null,
  created_at timestamp with time zone not null
);
create table public.comissao_regras (
  id uuid not null,
  cargo cargo_colaborador not null,
  nome text not null,
  tipo text not null,
  valor numeric(14,4) not null,
  meta_base numeric(14,2),
  configuracao jsonb not null,
  ativo boolean not null,
  vigencia_inicio date not null,
  vigencia_fim date,
  created_at timestamp with time zone not null
);
create table public.comissoes (
  id uuid not null,
  colaborador_id uuid not null,
  cargo cargo_colaborador not null,
  cliente_id uuid,
  agendamento_id uuid,
  boleto_id uuid,
  evento text not null,
  chave_evento text not null,
  valor numeric(12,2) not null,
  status text not null,
  gerado_por uuid,
  pago_em timestamp with time zone,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null
);
create table public.conciliacao_pagamentos (
  id uuid not null,
  banco text not null,
  identificador_externo text,
  cliente_id uuid,
  boleto_id uuid,
  data_pagamento date not null,
  valor_recebido numeric(12,2) not null,
  metodo_pagamento metodo_conciliacao_pagamento not null,
  status status_conciliacao_pagamento not null,
  dados_origem jsonb,
  observacao text,
  motivo_divergencia text,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null
);
create table public.conciliacao_pagamentos_historico (
  id uuid not null,
  conciliacao_pagamento_id uuid not null,
  usuario text not null,
  created_at timestamp with time zone not null,
  status_anterior status_conciliacao_pagamento,
  status_novo status_conciliacao_pagamento not null,
  cliente_id uuid,
  boleto_id uuid,
  observacao text,
  motivo_divergencia text
);
create table public.configuracoes (
  id integer not null,
  nome_clinica text not null,
  meta_orcamento_mensal numeric(12,2) not null,
  frase_sonho text not null,
  updated_at timestamp with time zone not null,
  pix_chave text not null,
  pix_qrcode_base64 text not null,
  whatsapp_contato text not null,
  telefone_contato text not null,
  desconto_pix_percentual numeric(5,2) not null,
  pix_desconto_percentual numeric(5,2) not null,
  agenda_liberacao_financeira_bloqueada boolean not null,
  cirurgia_intervalo_minimo_dias integer not null
);
create table public.conta_azul_vinculos (
  id uuid not null,
  boleto_id uuid not null,
  cliente_id uuid not null,
  marcador text not null,
  estado text not null,
  ca_contato_id text,
  ca_evento_id text,
  ca_parcela_id text,
  ca_versao integer,
  protocolo text,
  enviado_em timestamp with time zone,
  sra_snapshot jsonb not null,
  ca_snapshot jsonb not null,
  ca_baixa_id text,
  baixa_origem text,
  ultima_sincronizacao_em timestamp with time zone,
  ultimo_erro text,
  criado_por text,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null
);
create table public.crm_atribuicao_controle (
  id boolean not null,
  ativo boolean not null,
  aplicar boolean not null
);
create table public.crm_atribuicao_historico (
  id uuid not null,
  venda_id uuid not null,
  execucao_id uuid not null,
  ator text not null,
  resultado jsonb not null,
  antes jsonb not null,
  depois jsonb not null,
  criado_em timestamp with time zone not null
);
create table public.crm_atribuicoes (
  venda_id uuid not null,
  execucao_id uuid not null,
  estado text not null,
  cursor jsonb not null,
  resultado jsonb,
  erro text,
  tentativas integer not null,
  versao integer not null,
  lease uuid,
  lease_ate timestamp with time zone,
  proxima_tentativa timestamp with time zone not null,
  solicitado_por text not null,
  atualizado_em timestamp with time zone not null
);
create table public.crm_rd_contatos (
  id text not null,
  nome text,
  emails text[] not null,
  telefones text[] not null,
  criado_em timestamp with time zone,
  visto_em timestamp with time zone not null,
  dados jsonb
);
create table public.crm_rd_negociacoes (
  id text not null,
  pipeline_id text,
  stage_id text,
  status text,
  owner_id text,
  criada_em timestamp with time zone,
  contact_ids text[] not null,
  source_id text,
  campaign_id text,
  campos_origem jsonb not null,
  vista_em timestamp with time zone not null,
  fonte text,
  campanha text,
  situacao text,
  origem jsonb,
  resolvida_em timestamp with time zone
);
create table public.crm_vendas_entrada (
  id uuid not null,
  provedor text not null,
  external_deal_id text,
  transaction_uuid text,
  event_name text not null,
  cliente_nome text,
  cliente_cpf text,
  cliente_email text,
  cliente_telefone text,
  campanha text,
  origem text,
  vendedor text,
  valor_contrato numeric(14,2),
  modalidade text,
  percentual_minimo numeric(5,2),
  payload jsonb not null,
  status text not null,
  erro text,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null
);
create table public.datas (
  id uuid not null,
  data date not null,
  vagas_totais integer not null,
  status status_data not null,
  observacoes_internas text,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null,
  fechamento_manual boolean not null
);
create table public.datas_liberacao_financeira (
  id uuid not null,
  data date not null,
  status status_data not null,
  observacoes_internas text,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null,
  vagas_totais integer not null,
  fechamento_manual boolean not null
);
create table public.feedback_jornada (
  id uuid not null,
  cliente_id uuid not null,
  nota smallint not null,
  comentario text,
  enviado_google boolean not null,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null
);
create table public.financeiro_recebimentos (
  id uuid not null,
  boleto_id uuid not null,
  cliente_id uuid not null,
  valor_original numeric(12,2) not null,
  juros numeric(12,2) not null,
  multa numeric(12,2) not null,
  desconto numeric(12,2) not null,
  valor_recebido numeric(12,2) not null,
  data_pagamento date,
  forma_pagamento text,
  instituicao_conta text,
  origem text not null,
  status_validacao text not null,
  comprovante_url text,
  external_payment_id text,
  external_reference text,
  origem_boleto text,
  instituicao_financeira text,
  observacao text,
  motivo_rejeicao text,
  idempotency_key text not null,
  criado_por text not null,
  validado_por text,
  validado_em timestamp with time zone,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null
);
create table public.frases_do_dia (
  id uuid not null,
  data date not null,
  segmento text not null,
  tema text not null,
  texto text not null,
  origem text not null,
  modelo text,
  created_at timestamp with time zone not null
);
create table public.home_campanhas_config (
  id text not null,
  base_id text,
  ativo boolean,
  ordem integer,
  dados jsonb not null,
  atualizado_por text,
  atualizado_em timestamp with time zone not null,
  excluido_em timestamp with time zone
);
create table public.importacoes_boletos (
  id uuid not null,
  cliente_id uuid,
  carne_id uuid,
  boleto_id uuid,
  instituicao_financeira text,
  nosso_numero text,
  numero_documento text,
  identificador_externo text,
  linha_digitavel text,
  codigo_barras text,
  nome_pagador_extraido text,
  cpf_pagador_extraido text,
  valor_extraido numeric(12,2),
  vencimento_extraido date,
  numero_parcela integer,
  dados_extraidos jsonb not null,
  arquivo_nome text,
  arquivo_mime text,
  arquivo_tamanho bigint,
  arquivo_sha256 text,
  arquivo_storage_path text,
  historico jsonb not null,
  status status_importacao_boleto not null,
  erro_detalhes text,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null,
  cliente_sugerido_id uuid,
  carne_sugerido_id uuid,
  boleto_sugerido_id uuid,
  cliente_vinculado_id uuid,
  carne_vinculado_id uuid,
  boleto_vinculado_id uuid,
  pontuacao_confianca integer,
  nivel_confianca text,
  status_vinculacao text not null,
  analise_detalhada jsonb not null
);
create table public.indicacoes_clientes (
  id uuid not null,
  indicador_cliente_id uuid not null,
  nome_indicado text not null,
  telefone_indicado text,
  rd_lead_id text,
  status text not null,
  pontos_creditados integer not null,
  created_at timestamp with time zone not null,
  consentimento_contato boolean not null,
  consentimento_registrado_em timestamp with time zone,
  indicado_cliente_id uuid,
  observacao text,
  status_atualizado_em timestamp with time zone,
  status_atualizado_por text,
  pontos_creditados_em timestamp with time zone
);
create table public.integracao_catalogos (
  provedor text not null,
  chave text not null,
  dados jsonb not null,
  atualizado_em timestamp with time zone not null,
  duracao_ms integer,
  erro text,
  erro_em timestamp with time zone
);
create table public.integracao_conflitos (
  id uuid not null,
  provedor text not null,
  referencia uuid,
  vinculo_id uuid,
  tipo text not null,
  descricao text not null,
  dados_sra jsonb not null,
  dados_externos jsonb not null,
  estado text not null,
  resolucao text,
  nota text,
  resolvido_por text,
  resolvido_em timestamp with time zone,
  created_at timestamp with time zone not null
);
create table public.integracao_cursores (
  provedor text not null,
  nome text not null,
  valor timestamp with time zone not null,
  atualizado_em timestamp with time zone not null
);
create table public.integracao_eventos (
  id uuid not null,
  provedor text not null,
  event_id text,
  event_type text not null,
  referencia text,
  payload jsonb not null,
  status text not null,
  erro text,
  processado_em timestamp with time zone,
  created_at timestamp with time zone not null
);
create table public.integracao_fila (
  id uuid not null,
  provedor text not null,
  operacao text not null,
  referencia uuid,
  payload jsonb not null,
  estado text not null,
  tentativas integer not null,
  max_tentativas integer not null,
  proxima_tentativa_em timestamp with time zone not null,
  ultimo_erro text,
  chave_idempotencia text not null,
  criado_por text,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null,
  concluida_em timestamp with time zone,
  grupo text
);
create table public.integracao_importacao_itens (
  id uuid not null,
  importacao_id uuid not null,
  external_id text not null,
  resultado text not null,
  motivo text,
  correspondencias jsonb not null,
  nova_venda_id uuid,
  dados jsonb not null,
  revisado_por text,
  revisado_em timestamp with time zone,
  created_at timestamp with time zone not null
);
create table public.integracao_importacoes (
  id uuid not null,
  provedor text not null,
  origem text not null,
  status text not null,
  filtro text,
  totais jsonb not null,
  erro text,
  iniciado_por text,
  iniciado_em timestamp with time zone not null,
  concluido_em timestamp with time zone
);
create table public.integracao_pendencias (
  id uuid not null,
  provedor text not null,
  tipo text not null,
  external_id text not null,
  importacao_id uuid,
  nova_venda_id uuid,
  origem text,
  motivo text not null,
  campos_faltantes text[] not null,
  acao_necessaria text not null,
  dados jsonb not null,
  estado text not null,
  resolucao text,
  nota text,
  ocorrencias integer not null,
  primeira_ocorrencia_em timestamp with time zone not null,
  ultima_ocorrencia_em timestamp with time zone not null,
  resolvido_por text,
  resolvido_em timestamp with time zone
);
create table public.integracao_travas (
  nome text not null,
  ate timestamp with time zone not null
);
create table public.integracao_uso (
  provedor text not null,
  funcao text not null,
  dia date not null,
  chamadas integer not null
);
create table public.integracoes_config (
  provedor text not null,
  funcao text not null,
  config jsonb not null,
  versao integer not null,
  atualizado_por text,
  atualizado_em timestamp with time zone not null
);
create table public.integracoes_credenciais (
  id uuid not null,
  provedor text not null,
  chave text not null,
  valor_cifrado text not null,
  valor_iv text not null,
  valor_mascarado text not null,
  ativo boolean not null,
  atualizado_por text,
  criado_em timestamp with time zone not null,
  atualizado_em timestamp with time zone not null
);
create table public.integracoes_estado (
  provedor text not null,
  ativo boolean not null,
  atualizado_por text,
  atualizado_em timestamp with time zone not null
);
create table public.login_rate_limits (
  chave text not null,
  falhas integer not null,
  janela_iniciada_em timestamp with time zone not null,
  bloqueado_ate timestamp with time zone,
  updated_at timestamp with time zone not null
);
create table public.logs_alteracoes (
  id uuid not null,
  usuario text not null,
  acao text not null,
  entidade text not null,
  entidade_id text,
  detalhes jsonb,
  created_at timestamp with time zone not null
);
create table public.mensagens_do_dia (
  data date not null,
  status text not null,
  texto text,
  tema text,
  origem text,
  modelo text,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null,
  erro text
);
create table public.mensagens_motivacionais (
  id uuid not null,
  cargo cargo_colaborador,
  titulo text not null,
  mensagem text not null,
  programada_para timestamp with time zone,
  ativo boolean not null,
  created_by uuid,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null
);
create table public.metas_colaboradores (
  id uuid not null,
  colaborador_id uuid not null,
  ano integer not null,
  mes integer not null,
  meta_minima numeric(12,2) not null,
  percentual_comissao numeric(7,4),
  comissao_estimada numeric(12,2),
  comissao_final numeric(12,2),
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null
);
create table public.monitoramento_acessos (
  id bigint generated always as identity not null,
  criado_em timestamp with time zone not null,
  actor_type text not null,
  actor_id uuid not null,
  tela text not null,
  rota text,
  sessao_id text,
  device_key text,
  device_type text,
  display_mode text,
  is_pwa_installed boolean,
  user_agent text
);
create table public.monitoramento_erros (
  id uuid not null,
  criado_em timestamp with time zone not null,
  origem text not null,
  nivel text not null,
  rota text,
  metodo text,
  status_http integer,
  codigo text,
  mensagem text not null,
  stack text,
  componente text,
  request_id text,
  user_agent text,
  ambiente text,
  detalhes jsonb not null,
  action text,
  actor_type text,
  actor_id text,
  duration_ms integer
);
create table public.notificacao_agendadas (
  id uuid not null,
  cliente_id uuid not null,
  tipo text not null,
  referencia_id uuid,
  titulo text,
  corpo text,
  emoji text,
  data_envio timestamp with time zone,
  status text,
  tentativas integer,
  erro_mensagem text,
  created_at timestamp with time zone,
  updated_at timestamp with time zone
);
create table public.notificacao_eventos (
  chave text not null,
  categoria text not null,
  nome text not null,
  quando text not null,
  destino text not null,
  titulo text not null,
  corpo text not null,
  emoji text,
  variaveis text[] not null,
  is_active boolean not null,
  updated_at timestamp with time zone not null
);
create table public.notificacao_logs (
  id uuid not null,
  cliente_id uuid not null,
  notificacao_id uuid,
  tipo text not null,
  titulo text,
  corpo text,
  status text,
  push_token text,
  erro_mensagem text,
  opened_at timestamp with time zone,
  created_at timestamp with time zone,
  referencia_id uuid,
  push_enviadas integer not null,
  push_falhas integer not null,
  push_status text
);
create table public.notificacao_lote_itens (
  id uuid not null,
  lote_id uuid not null,
  cliente_id uuid not null,
  segmento text not null,
  parcelas jsonb not null,
  quantidade_parcelas integer not null,
  valor_total numeric(12,2) not null,
  maior_atraso integer not null,
  titulo text,
  mensagem text,
  gerada_por text,
  gerada_em timestamp with time zone,
  editada_por text,
  status text not null,
  motivo text,
  notificacao_id uuid,
  push_status text,
  processado_em timestamp with time zone,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null
);
create table public.notificacao_lotes (
  id uuid not null,
  tipo text not null,
  status text not null,
  data_referencia date not null,
  origem text not null,
  criado_por text not null,
  aprovado_por text,
  aprovado_em timestamp with time zone,
  cancelado_por text,
  cancelado_em timestamp with time zone,
  processamento_iniciado_em timestamp with time zone,
  concluido_em timestamp with time zone,
  prompt_version text,
  modelo text,
  instrucao text,
  erro text,
  config jsonb not null,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null
);
create table public.notificacao_templates (
  id uuid not null,
  tipo text not null,
  dias_referencia integer,
  titulo text not null,
  corpo text not null,
  emoji text,
  is_active boolean,
  created_at timestamp with time zone,
  updated_at timestamp with time zone,
  titulo_multiplas text,
  corpo_multiplas text
);
create table public.notificacao_templates_backup_092 (
  id uuid,
  tipo text,
  dias_referencia integer,
  titulo text,
  corpo text,
  emoji text,
  is_active boolean,
  created_at timestamp with time zone,
  updated_at timestamp with time zone
);
create table public.notificacoes_cliente (
  id uuid not null,
  cliente_id uuid not null,
  tipo text not null,
  titulo text not null,
  mensagem text not null,
  emoji text,
  destino text,
  referencia_id uuid,
  lida boolean not null,
  created_at timestamp with time zone not null,
  evento text,
  chave_dedupe text
);
create table public.notificacoes_colaboradores (
  id uuid not null,
  colaborador_id uuid not null,
  tipo text not null,
  titulo text not null,
  mensagem text not null,
  data_referencia date,
  lida boolean not null,
  created_at timestamp with time zone not null
);
create table public.notificacoes_config (
  id uuid not null,
  chave text not null,
  valor text,
  tipo text,
  descricao text,
  updated_at timestamp with time zone
);
create table public.novas_vendas (
  id uuid not null,
  rd_station_id text not null,
  cliente_id uuid,
  nome_completo text,
  cpf text,
  telefone text,
  email text,
  data_venda timestamp with time zone not null,
  vendedora_responsavel text,
  valor_contrato numeric(12,2),
  quantidade_parcelas integer,
  valor_parcela numeric(12,2),
  taxa_administrativa numeric(8,2),
  tipo_venda text,
  origem_venda text,
  status status_nova_venda not null,
  payload_original jsonb,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null,
  vendedora_id uuid,
  campanha_local text,
  rd_contact_id text,
  rd_campaign_id text,
  rd_source_id text,
  rd_owner_id text,
  rd_pipeline_id text,
  rd_stage_id text,
  rd_status text,
  rd_nome_original text,
  rd_cpf_original text,
  rd_telefone_original text,
  rd_email_original text,
  rd_campanha_original text,
  rd_origem_original text,
  rd_vendedora_original text,
  rd_valor_original numeric(14,2),
  rd_updated_at timestamp with time zone,
  sincronizado_rd_em timestamp with time zone,
  rd_excluido_em timestamp with time zone,
  rd_snapshot jsonb not null,
  procedimento_local text,
  banco_local text,
  rd_procedimento_original text,
  rd_banco_original text,
  importacao_id uuid,
  origem_atribuicao jsonb
);
create table public.novas_vendas_backup_outros_funis_20260929 (
  id uuid,
  rd_station_id text,
  cliente_id uuid,
  nome_completo text,
  cpf text,
  telefone text,
  email text,
  data_venda timestamp with time zone,
  vendedora_responsavel text,
  valor_contrato numeric(12,2),
  quantidade_parcelas integer,
  valor_parcela numeric(12,2),
  taxa_administrativa numeric(8,2),
  tipo_venda text,
  origem_venda text,
  status status_nova_venda,
  payload_original jsonb,
  created_at timestamp with time zone,
  updated_at timestamp with time zone,
  vendedora_id uuid,
  campanha_local text,
  rd_contact_id text,
  rd_campaign_id text,
  rd_source_id text,
  rd_owner_id text,
  rd_pipeline_id text,
  rd_stage_id text,
  rd_status text,
  rd_nome_original text,
  rd_cpf_original text,
  rd_telefone_original text,
  rd_email_original text,
  rd_campanha_original text,
  rd_origem_original text,
  rd_vendedora_original text,
  rd_valor_original numeric(14,2),
  rd_updated_at timestamp with time zone,
  sincronizado_rd_em timestamp with time zone,
  rd_excluido_em timestamp with time zone,
  rd_snapshot jsonb,
  procedimento_local text,
  banco_local text,
  rd_procedimento_original text,
  rd_banco_original text,
  importacao_id uuid,
  backup_itens_ids jsonb,
  backup_pendencias_ids jsonb,
  backup_em timestamp with time zone
);
create table sra_internal.operational_checkpoints (
  task_key text not null,
  created_at timestamp with time zone not null,
  snapshot jsonb not null
);
create table public.pagamentos_externos (
  id uuid not null,
  cliente_id uuid,
  boleto_id uuid,
  provedor text not null,
  external_payment_id text not null,
  external_reference text,
  valor numeric(14,2),
  status_provedor text,
  status_validacao text not null,
  metodo text,
  pago_em timestamp with time zone,
  payload jsonb not null,
  analisado_por uuid,
  analisado_em timestamp with time zone,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null
);
create table public.push_tokens (
  id uuid not null,
  cliente_id uuid not null,
  token text not null,
  device_name text,
  is_active boolean,
  created_at timestamp with time zone,
  last_used timestamp with time zone
);
create table public.regras_operacionais (
  id smallint not null,
  prazo_liberacao_dias_uteis integer not null,
  teto_mensal_operacional numeric(14,2) not null,
  percentual_12_24x numeric(5,2) not null,
  percentual_36x numeric(5,2) not null,
  percentual_48_72x numeric(5,2) not null,
  app_exige_parcela boolean not null,
  app_exige_procedimento boolean not null,
  atualizado_em timestamp with time zone not null,
  atualizado_por text
);
create table public.relatorios_exportacoes (
  id uuid not null,
  modulo text not null,
  relatorio_id text not null,
  formato text not null,
  filtros jsonb not null,
  colunas jsonb not null,
  total_linhas integer not null,
  nome_arquivo text not null,
  gerado_por text not null,
  created_at timestamp with time zone not null
);
create table public.solicitacoes_liberacao_financeira (
  id uuid not null,
  cliente_id uuid not null,
  forma_custeio forma_custeio_restante not null,
  saldo_restante numeric(12,2) not null,
  taxa_cartao numeric(12,2) not null,
  total_com_taxa numeric(12,2) not null,
  status status_solicitacao_liberacao not null,
  observacao text,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null,
  agendamento_id uuid
);
create table public.solicitacoes_remarcacao_agendamento (
  id uuid not null,
  cliente_id uuid not null,
  agendamento_id uuid not null,
  tipo text not null,
  data_id uuid,
  data_solicitada date,
  horario_termos time without time zone,
  status text not null,
  observacao text,
  analisada_por uuid,
  analisada_em timestamp with time zone,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null
);
create table public.treinamento_progresso (
  treinamento_id uuid not null,
  colaborador_id uuid not null,
  progresso integer not null,
  concluido_em timestamp with time zone,
  updated_at timestamp with time zone not null
);
create table public.treinamentos (
  id uuid not null,
  titulo text not null,
  descricao text,
  tipo text not null,
  conteudo_url text,
  conteudo_texto text,
  cargos cargo_colaborador[] not null,
  obrigatorio boolean not null,
  ativo boolean not null,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null
);
create table public.web_push_subscriptions (
  id uuid not null,
  cliente_id uuid not null,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamp with time zone not null,
  updated_at timestamp with time zone not null,
  device_key text
);
