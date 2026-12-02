-- `geom_publica` fica como está: sem a view, nada a publica. O papel `imobiliary_vitrine` é do
-- servidor e permanece, sem privilégios neste banco.
DROP POLICY publico_ver ON public.listing_photo;
REVOKE ALL ON public.listing_photo FROM imobiliary_public;
-- O dono do esquema apaga a view e a função mesmo sendo de outro papel.
DROP FUNCTION vitrine.localizacao_desbloqueada(text, text);
DROP VIEW vitrine.listing_public;
DROP SCHEMA vitrine;
DROP POLICY vitrine_ler ON public.listing;
DROP POLICY vitrine_ler ON public.organization;
DROP POLICY vitrine_ler ON public.location_unlock;
REVOKE ALL ON public.listing, public.organization, public.location_unlock FROM imobiliary_vitrine;
REVOKE ALL ON FUNCTION app.org_id() FROM imobiliary_vitrine;
REVOKE ALL ON SCHEMA app FROM imobiliary_vitrine;
DROP TRIGGER listing_geom_publica ON public.listing;
DROP FUNCTION app.definir_geom_publica(), app.geom_publica(text, public.geometry, public.nivel_localizacao),
  app.ponto_da_rua(public.geometry), app.deslocar_ponto(text, public.geometry), app.rua_sem_numero(text);
DROP TABLE app.sal_localizacao;
