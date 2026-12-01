-- Corrección: el esquema 01 creaba policies pero no concedía privilegios de tabla.
-- En el proyecto ya creado, anon recibía 42501 permission denied for table config
-- (y lo mismo en servicios, sedes y horario_local), así que la web no podía leer
-- el catálogo. Las RPC sí respondían. Pegar este archivo en el SQL Editor.
-- Es idempotente. No vuelve a crear policies.

grant select on public.config, public.sedes, public.servicios, public.horario_local to anon, authenticated;
grant update on public.config to authenticated;
grant insert, update, delete on public.servicios to authenticated;
grant insert, update, delete on public.horario_local to authenticated;
grant insert, update, delete on public.sedes to authenticated;
grant select, update on public.reservas to authenticated;
grant select on public.admins to authenticated;