-- Feed VRSync (RF-48): o portal chega só com o token, sem sessão nem organização no contexto. Como
-- em `app.org_por_host`, a função devolve apenas a organização; o resto é lido no escopo dela.
-- Compara resumos: o tempo da resposta não depende de quantos caracteres do token batem.
CREATE FUNCTION app.org_por_feed(p_token text) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
  AS $$
    SELECT org_id FROM public.feed_export
    WHERE formato = 'vrsync'
      AND sha256(convert_to(token, 'UTF8')) = sha256(convert_to(p_token, 'UTF8'))
  $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.org_por_feed(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.org_por_feed(text) TO imobiliary_app;
