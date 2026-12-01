-- Pupilos Barber · esquema base (derivado del modelo de La Mansión, SIN fidelidad,
-- un solo barbero, sin tablas de monitoreo ni avisos a n8n).
-- Pegar completo en el SQL Editor del proyecto Supabase de Pupilos Barber.
-- Es idempotente en lo posible: usar solo en un proyecto nuevo/vacío.

-- ========== TABLAS ==========
create table if not exists public.config (
  id integer primary key default 1 check (id = 1),
  reservas_activas boolean not null default true,
  paso_min integer not null default 30 check (paso_min between 10 and 120),
  anticipacion_min integer not null default 60 check (anticipacion_min between 0 and 1440),
  dias_max integer not null default 30 check (dias_max between 1 and 90),
  cancelar_min integer not null default 120 check (cancelar_min between 0 and 2880),
  politica_version text not null default '1.0',
  capacidad integer not null default 1 check (capacidad between 1 and 50)
);
insert into public.config (id) values (1) on conflict do nothing;

create table if not exists public.sedes (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (char_length(nombre) between 2 and 80),
  direccion text check (direccion is null or char_length(direccion) <= 160),
  ciudad text default 'Funza',
  telefono text check (telefono is null or char_length(telefono) <= 20),
  orden integer not null default 0,
  activa boolean not null default true
);

create table if not exists public.servicios (
  id uuid primary key default gen_random_uuid(),
  categoria text not null default 'Cortes' check (char_length(categoria) between 2 and 40),
  nombre text not null check (char_length(nombre) between 2 and 80),
  descripcion text check (descripcion is null or char_length(descripcion) <= 200),
  precio integer check (precio is null or precio >= 0),
  duracion_min integer not null default 30 check (duracion_min between 10 and 240),
  orden integer not null default 0,
  activo boolean not null default true,
  foto text
);

create table if not exists public.horario_local (
  dia integer primary key check (dia between 1 and 7),
  abre time not null,
  cierra time not null,
  descanso_inicio time,
  descanso_fin time,
  activo boolean not null default true
);

create table if not exists public.bloqueos (
  id uuid primary key default gen_random_uuid(),
  fecha date not null,
  inicio time not null default '00:00',
  fin time not null default '23:59',
  motivo text check (motivo is null or char_length(motivo) <= 120)
);

create table if not exists public.reservas (
  id uuid primary key default gen_random_uuid(),
  token uuid not null unique default gen_random_uuid(),
  numero bigint generated always as identity,
  sede_id uuid not null references public.sedes(id),
  servicio_id uuid not null references public.servicios(id),
  servicio_nombre text not null,
  precio integer,
  duracion_min integer not null,
  fecha date not null,
  hora time not null,
  nombre text not null check (char_length(nombre) between 2 and 80),
  telefono text not null check (telefono ~ '^3[0-9]{9}$'),
  notas text check (notas is null or char_length(notas) <= 200),
  estado text not null default 'pendiente'
    check (estado in ('pendiente','confirmada','completada','cancelada','no_asistio')),
  avisado boolean not null default false,
  politica_version text,
  autorizo_datos_en timestamptz,
  creada_en timestamptz not null default now(),
  origen text not null default 'web' check (origen in ('web','panel'))
);
create index if not exists reservas_fecha on public.reservas (fecha, estado);
create index if not exists reservas_telefono on public.reservas (telefono);

create table if not exists public.eventos (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('visita','clic_whatsapp','clic_llamar','clic_mapa','reserva_iniciada','clic_servicio')),
  servicio_nombre text check (servicio_nombre is null or char_length(servicio_nombre) <= 80),
  creado_en timestamptz not null default now()
);

-- Barbero(s) con acceso al panel: ligados a Supabase Auth.
create table if not exists public.admins (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text
);

-- ========== RLS ==========
alter table public.config enable row level security;
alter table public.sedes enable row level security;
alter table public.servicios enable row level security;
alter table public.horario_local enable row level security;
alter table public.bloqueos enable row level security;
alter table public.reservas enable row level security;
alter table public.eventos enable row level security;
alter table public.admins enable row level security;

create or replace function public.es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where id = auth.uid());
$$;

-- Lectura pública solo de lo que la web necesita
create policy "config publica" on public.config for select to anon, authenticated using (true);
create policy "config admin edita" on public.config for update to authenticated using (public.es_admin()) with check (public.es_admin());
create policy "sedes publicas" on public.sedes for select to anon, authenticated using (activa);
create policy "sedes admin" on public.sedes for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy "servicios publicos" on public.servicios for select to anon, authenticated using (activo);
create policy "servicios admin leen" on public.servicios for select to authenticated using (public.es_admin());
create policy "servicios admin escribe" on public.servicios for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy "horario publico" on public.horario_local for select to anon, authenticated using (true);
create policy "horario admin" on public.horario_local for all to authenticated using (public.es_admin()) with check (public.es_admin());
create policy "bloqueos admin" on public.bloqueos for all to authenticated using (public.es_admin()) with check (public.es_admin());
-- reservas: el público NO lee la tabla; usa funciones por token. El admin lee y edita.
create policy "reservas admin leen" on public.reservas for select to authenticated using (public.es_admin());
create policy "reservas admin editan" on public.reservas for update to authenticated using (public.es_admin()) with check (public.es_admin());
create policy "eventos admin leen" on public.eventos for select to authenticated using (public.es_admin());
create policy "admins ven" on public.admins for select to authenticated using (id = auth.uid());

-- ========== FUNCIONES ==========
create or replace function public._cupo_libre(p_fecha date, p_ini timestamp, p_dur integer, p_excluir uuid default null)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_cap int;
begin
  select capacidad into v_cap from public.config where id = 1;
  return not exists (
    select 1 from (
      select p_ini as t
      union
      select (p_fecha + r.hora) from public.reservas r
      where r.fecha = p_fecha and r.estado in ('pendiente','confirmada') and r.id is distinct from p_excluir
        and tsrange(p_fecha + r.hora, p_fecha + r.hora + make_interval(mins => r.duracion_min))
            && tsrange(p_ini, p_ini + make_interval(mins => p_dur))
    ) pts
    where (select count(*) from public.reservas r2
           where r2.fecha = p_fecha and r2.estado in ('pendiente','confirmada') and r2.id is distinct from p_excluir
             and (p_fecha + r2.hora) <= pts.t
             and pts.t < (p_fecha + r2.hora + make_interval(mins => r2.duracion_min))) >= v_cap
  );
end $$;

create or replace function public.horas_disponibles(p_fecha date, p_duracion integer default 30)
returns table(slot time) language plpgsql stable security definer set search_path = public as $$
declare v_paso int; v_antic int; v_max int;
  v_ahora timestamp := (now() at time zone 'America/Bogota');
begin
  select paso_min, anticipacion_min, dias_max into v_paso, v_antic, v_max from public.config where id = 1;
  if p_fecha < v_ahora::date or p_fecha > v_ahora::date + v_max then return; end if;
  return query
  select s.t::time
  from public.horario_local h
  cross join lateral generate_series(
    (p_fecha + h.abre)::timestamp,
    (p_fecha + h.cierra - make_interval(mins => p_duracion))::timestamp,
    make_interval(mins => v_paso)) as s(t)
  where h.dia = extract(isodow from p_fecha)::int and h.activo
    and s.t >= v_ahora + make_interval(mins => v_antic)
    and (h.descanso_inicio is null or not (
          tsrange(p_fecha + h.descanso_inicio, p_fecha + h.descanso_fin)
          && tsrange(s.t, s.t + make_interval(mins => p_duracion))))
    and not exists (select 1 from public.bloqueos b where b.fecha = p_fecha
        and tsrange(p_fecha + b.inicio, p_fecha + b.fin) && tsrange(s.t, s.t + make_interval(mins => p_duracion)))
    and public._cupo_libre(p_fecha, s.t, p_duracion, null)
  order by 1;
end $$;

create or replace function public.crear_reserva(p_servicio uuid, p_fecha date, p_hora time,
  p_nombre text, p_telefono text, p_notas text default null, p_autoriza boolean default false)
returns json language plpgsql security definer set search_path = public as $$
declare v_cfg public.config%rowtype; v_srv public.servicios%rowtype;
  v_tel text; v_num bigint; v_token uuid; v_sede uuid;
begin
  select * into v_cfg from public.config where id = 1;
  if not v_cfg.reservas_activas then raise exception 'reservas cerradas'; end if;
  if p_autoriza is not true then raise exception 'falta autorizacion'; end if;
  v_tel := regexp_replace(coalesce(p_telefono, ''), '\D', '', 'g');
  if v_tel ~ '^57[0-9]{10}$' then v_tel := substr(v_tel, 3); end if;
  if v_tel !~ '^3[0-9]{9}$' then raise exception 'celular invalido'; end if;
  if char_length(trim(coalesce(p_nombre, ''))) < 2 then raise exception 'nombre invalido'; end if;
  select * into v_srv from public.servicios where id = p_servicio and activo;
  if not found then raise exception 'servicio no disponible'; end if;
  select id into v_sede from public.sedes where activa order by orden, id limit 1;
  if (select count(*) from public.reservas where telefono = v_tel and estado in ('pendiente','confirmada')
        and fecha >= ((now() at time zone 'America/Bogota')::date)) >= 3 then
    raise exception 'limite de citas';
  end if;
  perform pg_advisory_xact_lock(hashtext('cupo' || p_fecha::text));
  if not exists (select 1 from public.horas_disponibles(p_fecha, v_srv.duracion_min) d where d.slot = p_hora) then
    raise exception 'horario no disponible';
  end if;
  insert into public.reservas (sede_id, servicio_id, servicio_nombre, precio, duracion_min,
      fecha, hora, nombre, telefono, notas, politica_version, autorizo_datos_en)
  values (v_sede, p_servicio, v_srv.nombre, v_srv.precio, v_srv.duracion_min,
      p_fecha, p_hora, trim(p_nombre), v_tel, left(nullif(trim(coalesce(p_notas, '')), ''), 200),
      v_cfg.politica_version, now())
  returning numero, token into v_num, v_token;
  return json_build_object('token', v_token, 'numero', v_num);
end $$;

create or replace function public.estado_reserva(p_token uuid)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'numero', r.numero, 'estado', r.estado, 'fecha', r.fecha, 'hora', to_char(r.hora, 'HH24:MI'),
    'servicio', r.servicio_nombre, 'precio', r.precio, 'duracion_min', r.duracion_min,
    'sede', s.nombre, 'direccion', s.direccion, 'nombre', r.nombre,
    'puede_cancelar', (r.estado in ('pendiente','confirmada')
      and (r.fecha + r.hora) - make_interval(mins => (select cancelar_min from public.config where id = 1))
          > (now() at time zone 'America/Bogota')))
  from public.reservas r join public.sedes s on s.id = r.sede_id
  where r.token = p_token;
$$;

create or replace function public.cancelar_reserva(p_token uuid)
returns json language plpgsql security definer set search_path = public as $$
declare r public.reservas%rowtype; v_c int;
begin
  select * into r from public.reservas where token = p_token for update;
  if not found then raise exception 'cita no encontrada'; end if;
  if r.estado not in ('pendiente','confirmada') then raise exception 'cita no cancelable'; end if;
  select cancelar_min into v_c from public.config where id = 1;
  if (r.fecha + r.hora) - make_interval(mins => v_c) <= (now() at time zone 'America/Bogota') then
    raise exception 'fuera de plazo';
  end if;
  update public.reservas set estado = 'cancelada', avisado = false where id = r.id;
  return json_build_object('ok', true);
end $$;

create or replace function public.reagendar_reserva(p_token uuid, p_fecha date, p_hora time)
returns json language plpgsql security definer set search_path = public as $$
declare r public.reservas%rowtype; v_c int;
begin
  select * into r from public.reservas where token = p_token for update;
  if not found then raise exception 'cita no encontrada'; end if;
  if r.estado not in ('pendiente','confirmada') then raise exception 'cita no cancelable'; end if;
  select cancelar_min into v_c from public.config where id = 1;
  if (r.fecha + r.hora) - make_interval(mins => v_c) <= (now() at time zone 'America/Bogota') then
    raise exception 'fuera de plazo';
  end if;
  perform pg_advisory_xact_lock(hashtext('cupo' || p_fecha::text));
  update public.reservas set estado = 'cancelada' where id = r.id;
  if not exists (select 1 from public.horas_disponibles(p_fecha, r.duracion_min) d where d.slot = p_hora) then
    raise exception 'horario no disponible';
  end if;
  update public.reservas set fecha = p_fecha, hora = p_hora, estado = 'pendiente', avisado = false where id = r.id;
  return json_build_object('ok', true);
end $$;

create or replace function public.registrar_evento(p_tipo text, p_servicio text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_tipo in ('visita','clic_whatsapp','clic_llamar','clic_mapa','reserva_iniciada','clic_servicio') then
    insert into public.eventos (tipo, servicio_nombre) values (p_tipo, left(p_servicio, 80));
  end if;
end $$;

create or replace function public.panel_resumen(p_desde date, p_hasta date)
returns json language plpgsql stable security definer set search_path = public as $$
declare r json;
begin
  if not public.es_admin() then raise exception 'no autorizado'; end if;
  with p as (select * from public.reservas where fecha between p_desde and p_hasta)
  select json_build_object(
    'reservas', (select count(*) from p where estado <> 'cancelada'),
    'canceladas', (select count(*) from p where estado = 'cancelada'),
    'no_asistio', (select count(*) from p where estado = 'no_asistio'),
    'completadas', (select count(*) from p where estado = 'completada'),
    'ingresos', (select coalesce(sum(precio), 0) from p where estado = 'completada'),
    'por_servicio', (select coalesce(json_agg(t), '[]'::json) from (
      select servicio_nombre as nombre, count(*) as cantidad from p where estado <> 'cancelada'
      group by 1 order by 2 desc limit 8) t),
    'por_dia', (select coalesce(json_agg(t order by t.dia), '[]'::json) from (
      select fecha as dia, count(*) as cantidad from p where estado <> 'cancelada' group by 1) t),
    'por_hora', (select coalesce(json_agg(t order by t.hora), '[]'::json) from (
      select extract(hour from hora)::int as hora, count(*) as cantidad from p where estado <> 'cancelada' group by 1) t),
    'visitas', (select count(*) from public.eventos where tipo = 'visita'
      and (creado_en at time zone 'America/Bogota')::date between p_desde and p_hasta),
    'clics_whatsapp', (select count(*) from public.eventos where tipo = 'clic_whatsapp'
      and (creado_en at time zone 'America/Bogota')::date between p_desde and p_hasta),
    'interacciones_servicio', (select coalesce(json_agg(t), '[]'::json) from (
      select servicio_nombre as nombre, count(*) as cantidad from public.eventos
      where tipo = 'clic_servicio' and servicio_nombre is not null
        and (creado_en at time zone 'America/Bogota')::date between p_desde and p_hasta
      group by 1 order by 2 desc limit 8) t)
  ) into r;
  return r;
end $$;

-- ========== PERMISOS DE FUNCIONES (denegar por defecto) ==========
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.horas_disponibles(date, integer) to anon, authenticated;
grant execute on function public.crear_reserva(uuid, date, time, text, text, text, boolean) to anon, authenticated;
grant execute on function public.estado_reserva(uuid) to anon, authenticated;
grant execute on function public.cancelar_reserva(uuid) to anon, authenticated;
grant execute on function public.reagendar_reserva(uuid, date, time) to anon, authenticated;
grant execute on function public.registrar_evento(text, text) to anon, authenticated;
grant execute on function public.es_admin() to authenticated;
grant execute on function public.panel_resumen(date, date) to authenticated;

-- Las policies no alcanzan: sin GRANT el rol anon/authenticated recibe 42501
-- (permission denied) aunque la fila cumpla la policy. Privilegios mínimos;
-- la policy sigue decidiendo qué filas se ven.
grant select on public.config, public.sedes, public.servicios, public.horario_local to anon, authenticated;
grant update on public.config to authenticated;
grant insert, update, delete on public.servicios to authenticated;
grant insert, update, delete on public.horario_local to authenticated;
grant insert, update, delete on public.sedes to authenticated;
grant select, update on public.reservas to authenticated;
grant select on public.admins to authenticated;
