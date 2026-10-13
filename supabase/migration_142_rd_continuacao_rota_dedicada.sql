-- Mapeamento de continuação do CRM em background, sem reimportação nem
-- mudança das escolhas de funis/etapas. A rota dedicada já existe no React.
-- Só a passagem PENDENTE dispara a continuação (15 em 15 minutos).
-- Substitui o despacho genérico, que concorria com Conta Azul, Webhooks e catálogo.
CREATE OR REPLACE FUNCTION public.integracoes_disparar_continuacao_crm()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_progresso jsonb;
BEGIN
  PERFORM sra_internal.scheduler_check();
  -- Preserve a retentativa de webhooks existente no cron de 15 min.
  PERFORM public.integracoes_disparar_fila_rd();
  IF NOT COALESCE((
      SELECT (config->>'ativo')::boolean FROM public.integracoes_config
      WHERE provedor='rd_station' AND funcao='importacao'),false)
  THEN RETURN; END IF;
  IF NOT COALESCE((
      SELECT ativo FROM public.integracoes_estado
      WHERE provedor='rd_station'),false)
  THEN RETURN; END IF;

  SELECT dados INTO v_progresso
  FROM public.integracao_catalogos
  WHERE provedor='rd_station' AND chave='crm_importacao_progresso';
  IF v_progresso IS NULL OR v_progresso->>'concluidaEm' IS NOT NULL
  THEN RETURN; END IF;

  -- Evita iniciar uma nova passagem e não toca no cursor existente.
  PERFORM sra_internal.scheduler_dispatch('/api/cron/integracoes/crm');
END;
$$;
