-- El usuario de la sesión, con nombre propio de Hour (ADR-318).
--
-- Decisión de Marco (30-11): seguir en Supabase sin quedar atrapados. La RLS
-- dice «quién eres» con `auth.uid()` en 540 sitios; mover la autenticación a
-- otro proveedor obliga a que esa función siga existiendo con el mismo
-- sentido. Desde ADR-318 las políticas y funciones nuevas no la llaman: llaman
-- a `public.current_user_id()`, y el día de cambiar de proveedor se cambia
-- solo su cuerpo (p. ej. leer `request.jwt.claims ->> 'sub'`).
--
-- LA FUNCIÓN YA EXISTÍA (checkpoint del 20-07) sin ningún uso, y como estaba
-- no servía de envoltorio general:
--   · SECURITY DEFINER sin necesidad (lee el claim de la petición, no tablas).
--   · EXECUTE solo para `authenticated`: una política sin `TO` (que vale para
--     `anon` también) que la llamara fallaría entera para anon con «permission
--     denied», y una función de `service_role` igual.
-- Aquí pasa a SECURITY INVOKER con el mismo cuerpo, la misma firma (sin
-- argumentos: no crea sobrecarga) y EXECUTE para los tres roles. Para anon y
-- `service_role` devuelve NULL, como `auth.uid()`.
--
-- NO CAMBIA NINGUNA POLÍTICA NI DATO: nada la usa todavía. Se puede reescribir
-- una política vieja con ella cuando se toque por otro motivo, no en bloque.
-- En una política, como `auth.uid()`, va dentro de un SELECT para que se
-- evalúe una vez por consulta: `(SELECT public.current_user_id())`.
--
-- Rollback: build/runbooks/rollback-20261130-current-user-id.sql.

CREATE OR REPLACE FUNCTION public.current_user_id()
  RETURNS uuid
  LANGUAGE sql
  STABLE
  SECURITY INVOKER
  SET search_path TO 'public', 'extensions', 'pg_temp'
AS $$
  SELECT auth.uid();  -- auth-directo: el envoltorio es el único sitio que la nombra
$$;

REVOKE ALL ON FUNCTION public.current_user_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_id() TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.current_user_id() IS
  'El usuario de la sesión (NULL sin sesión). ADR-318: las políticas y funciones nuevas la usan en vez de llamar al proveedor de auth; cambiar de proveedor cambia solo su cuerpo.';
