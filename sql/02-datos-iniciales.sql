-- Datos iniciales de Pupilos Barber. Precios, duraciones y horario son PLACEHOLDERS: confirmar con Miguel.
insert into public.sedes (nombre, direccion, ciudad, telefono)
select 'Pupilos Barber', 'Cra. 6 #23-70, Zuame', 'Funza', '3227192923'
where not exists (select 1 from public.sedes);

insert into public.servicios (categoria, nombre, descripcion, precio, duracion_min, orden)
select * from (values
  ('Cortes','Corte clásico','Corte con máquina y tijera, con acabado definido.',null::int,30,1),
  ('Cortes','Corte + barba','Corte y perfilado de barba en una misma cita.',null::int,45,2),
  ('Barba','Perfilado de barba','Diseño y definición de la barba.',null::int,20,3),
  ('Cortes','Corte + cejas','Corte con arreglo de cejas.',null::int,40,4)
) v(categoria,nombre,descripcion,precio,duracion_min,orden)
where not exists (select 1 from public.servicios);

-- Horario provisional lunes a sábado 9:00-19:00 (domingo cerrado). Confirmar.
insert into public.horario_local (dia, abre, cierra, activo)
select d, '09:00', '19:00', d <> 7 from generate_series(1,7) d
on conflict (dia) do nothing;
