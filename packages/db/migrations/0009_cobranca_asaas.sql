ALTER TABLE "invoice" ADD COLUMN "forma_pagamento" "forma_pagamento";--> statement-breakpoint
-- Webhook do Asaas (E15-01) chega sem organização no contexto. Como em `app.org_por_host`, a função
-- devolve só a organização; o resto é lido e gravado no escopo dela. Acha pelo id da assinatura
-- no Asaas ou, enquanto ele não foi gravado, pela referência enviada na criação (o id da linha).
CREATE FUNCTION app.org_da_cobranca(p_asaas_id text, p_referencia text) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
  AS $$
    SELECT org_id FROM public.subscription
    WHERE asaas_id = p_asaas_id OR (asaas_id IS NULL AND id = p_referencia)
    ORDER BY asaas_id NULLS LAST
    LIMIT 1
  $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.org_da_cobranca(text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.org_da_cobranca(text, text) TO imobiliary_jobs;