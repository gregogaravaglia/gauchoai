-- GauchoAI · esquema de base de datos para Supabase
-- Pegalo entero en Supabase → SQL Editor → New query → Run.
-- Se puede volver a correr sin perder datos.

-- ============ Tablas ============

-- Establecimientos (equipos). "data" = nombre, RENSPA y perfiles. "perms" = permisos por rol (solo el dueño los cambia).
create table if not exists public.establecimientos (
  code text primary key check (code ~ '^[A-Z0-9]{6}$'),
  data jsonb not null,
  perms jsonb not null default '{}'::jsonb,
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  updated_at timestamptz not null default now()
);
alter table public.establecimientos add column if not exists perms jsonb not null default '{}'::jsonb;

-- Quién tiene acceso a cada establecimiento y con qué rol.
create table if not exists public.accesos (
  est_code text not null references public.establecimientos(code) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  rol text not null default 'personal' check (rol in ('dueno','encargado','inseminador','veterinario','personal')),
  created_at timestamptz not null default now(),
  primary key (est_code, user_id)
);
alter table public.accesos add column if not exists rol text not null default 'personal';

-- Rondas de IATF (con su tacto y terneros). Sin costos.
create table if not exists public.rondas (
  id text primary key,
  est_code text not null references public.establecimientos(code) on delete cascade,
  data jsonb not null,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);
create index if not exists rondas_est_idx on public.rondas(est_code);

-- Costos de cada ronda, aparte: solo los ve quien tiene permiso "ver_costos".
create table if not exists public.costos (
  ronda_id text primary key references public.rondas(id) on delete cascade,
  est_code text not null references public.establecimientos(code) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- Registro de lecturas de fotos con IA (tope diario por usuario). Solo la función del servidor escribe acá.
create table if not exists public.lecturas (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  created_at timestamptz not null default now()
);
create index if not exists lecturas_user_idx on public.lecturas(user_id, created_at);

alter table public.establecimientos enable row level security;
alter table public.accesos enable row level security;
alter table public.rondas enable row level security;
alter table public.costos enable row level security;
alter table public.lecturas enable row level security;

-- ============ Permisos por rol ============

-- Permisos por defecto de cada rol (el dueño siempre tiene todo).
create or replace function public.perm_default(r text) returns jsonb language sql immutable as $$
  select case r
    when 'encargado'   then '{"ver_rondas":true,"editar":true,"ver_informe":true,"ver_costos":true,"exportar":true,"admin_equipo":false}'
    when 'veterinario' then '{"ver_rondas":true,"editar":true,"ver_informe":true,"ver_costos":false,"exportar":true,"admin_equipo":false}'
    when 'inseminador' then '{"ver_rondas":true,"editar":true,"ver_informe":true,"ver_costos":false,"exportar":false,"admin_equipo":false}'
    else '{"ver_rondas":false,"editar":false,"ver_informe":false,"ver_costos":false,"exportar":false,"admin_equipo":false}'
  end::jsonb
$$;

create or replace function public.es_miembro(c text) returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from accesos where est_code = c and user_id = auth.uid())
$$;

create or replace function public.mi_rol(c text) returns text
language sql security definer set search_path = public stable as $$
  select rol from accesos where est_code = c and user_id = auth.uid()
$$;

create or replace function public.tiene_permiso(c text, p text) returns boolean
language sql security definer set search_path = public stable as $$
  select coalesce((
    select case when a.rol = 'dueno' then true
      else coalesce((e.perms -> a.rol ->> p)::boolean, (public.perm_default(a.rol) ->> p)::boolean, false) end
    from accesos a join establecimientos e on e.code = a.est_code
    where a.est_code = c and a.user_id = auth.uid()), false)
$$;

-- Mis permisos ya resueltos (y la matriz completa si soy el dueño).
create or replace function public.mis_permisos(c text) returns jsonb
language plpgsql security definer set search_path = public stable as $$
declare r text; m jsonb; res jsonb := '{}'::jsonb; k text;
begin
  select a.rol, e.perms into r, m from accesos a join establecimientos e on e.code = a.est_code
   where a.est_code = c and a.user_id = auth.uid();
  if r is null then return null; end if;
  foreach k in array array['ver_rondas','editar','ver_informe','ver_costos','exportar','admin_equipo'] loop
    res := res || jsonb_build_object(k, public.tiene_permiso(c, k));
  end loop;
  return jsonb_build_object('rol', r, 'perms', res, 'matriz', case when r = 'dueno' then m else null end);
end $$;

-- ============ Altas, uniones y roles ============

-- Quien crea un establecimiento queda como dueño.
create or replace function public.alta_creador() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into accesos(est_code, user_id, rol) values (new.code, new.created_by, 'dueno') on conflict do nothing;
  return new;
end $$;
drop trigger if exists t_alta_creador on public.establecimientos;
create trigger t_alta_creador after insert on public.establecimientos
  for each row execute function public.alta_creador();

-- Unirse con el código. Entra como "personal"; el dueño le asigna el rol después.
drop function if exists public.unirse(text);
create or replace function public.unirse(p_code text, p_nombre text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d jsonb; c text := upper(p_code);
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select data into d from establecimientos where code = c;
  if d is null then return null; end if;
  insert into accesos(est_code, user_id) values (c, auth.uid()) on conflict do nothing;
  if p_nombre is not null and length(trim(p_nombre)) > 0
     and not exists (select 1 from jsonb_array_elements(coalesce(d->'members','[]'::jsonb)) m where m->>'uid' = auth.uid()::text) then
    d := jsonb_set(d, '{members}', coalesce(d->'members','[]'::jsonb) || jsonb_build_object(
      'id', replace(gen_random_uuid()::text, '-', ''), 'name', left(trim(p_nombre), 60),
      'role', coalesce((select rol from accesos where est_code = c and user_id = auth.uid()), 'personal'),
      'uid', auth.uid()::text, 'added', (extract(epoch from now()) * 1000)::bigint));
    update establecimientos set data = d, updated_at = now() where code = c;
  end if;
  return d;
end $$;

-- Cambiar el rol de un perfil (dueño o quien administre el equipo). Solo el dueño puede nombrar otro dueño.
create or replace function public.asignar_rol(c text, p_member text, p_rol text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d jsonb; u text; i int;
begin
  if not public.tiene_permiso(c, 'admin_equipo') then raise exception 'sin permiso'; end if;
  if p_rol not in ('dueno','encargado','inseminador','veterinario','personal') then raise exception 'rol inválido'; end if;
  if p_rol = 'dueno' and public.mi_rol(c) <> 'dueno' then raise exception 'solo el dueño'; end if;
  select data into d from establecimientos where code = c;
  for i in 0 .. jsonb_array_length(coalesce(d->'members','[]'::jsonb)) - 1 loop
    if d->'members'->i->>'id' = p_member then
      u := d->'members'->i->>'uid';
      d := jsonb_set(d, array['members', i::text, 'role'], to_jsonb(p_rol));
    end if;
  end loop;
  update establecimientos set data = d, updated_at = now() where code = c;
  if u is not null then update accesos set rol = p_rol where est_code = c and user_id = u::uuid; end if;
  return d;
end $$;

-- Quitar a alguien del equipo (pierde el acceso).
create or replace function public.quitar_miembro(c text, p_member text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d jsonb; u text;
begin
  if not public.tiene_permiso(c, 'admin_equipo') then raise exception 'sin permiso'; end if;
  select data into d from establecimientos where code = c;
  select m->>'uid' into u from jsonb_array_elements(d->'members') m where m->>'id' = p_member;
  if u = auth.uid()::text then raise exception 'no podés quitarte a vos mismo'; end if;
  d := jsonb_set(d, '{members}', coalesce((select jsonb_agg(m) from jsonb_array_elements(d->'members') m where m->>'id' <> p_member), '[]'::jsonb));
  update establecimientos set data = d, updated_at = now() where code = c;
  if u is not null then delete from accesos where est_code = c and user_id = u::uuid and rol <> 'dueno'; end if;
  return d;
end $$;

-- Guardar la matriz de permisos (solo el dueño).
create or replace function public.guardar_permisos(c text, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.mi_rol(c) <> 'dueno' then raise exception 'solo el dueño'; end if;
  update establecimientos set perms = p, updated_at = now() where code = c;
end $$;

-- Vista de campo: caravanas, categoría y resultado del tacto, sin toros, inseminadores, notas ni costos.
create or replace function public.vista_basica(c text) returns jsonb
language sql security definer set search_path = public stable as $$
  select case when public.es_miembro(c) then coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'data', jsonb_build_object(
    'id', r.id, 'estId', r.est_code, 'name', r.data->>'name', 'date', r.data->>'date', 'updated', r.data->'updated',
    'rows', coalesce((select jsonb_agg(jsonb_build_object('tag', x->>'tag', 'category', x->>'category', 'result', x->>'result'))
                      from jsonb_array_elements(r.data->'rows') x), '[]'::jsonb)))), '[]'::jsonb) end
  from rondas r where r.est_code = c and coalesce(r.data->>'kind','') <> 'campo'
$$;

-- ============ Reglas de acceso (RLS) ============

drop policy if exists est_select on public.establecimientos;
drop policy if exists est_insert on public.establecimientos;
drop policy if exists est_update on public.establecimientos;
create policy est_select on public.establecimientos for select to authenticated using (public.es_miembro(code));
create policy est_insert on public.establecimientos for insert to authenticated with check (created_by = auth.uid());
create policy est_update on public.establecimientos for update to authenticated
  using (public.tiene_permiso(code, 'admin_equipo')) with check (public.tiene_permiso(code, 'admin_equipo'));

drop policy if exists acc_select on public.accesos;
drop policy if exists acc_delete on public.accesos;
create policy acc_select on public.accesos for select to authenticated using (user_id = auth.uid());
create policy acc_delete on public.accesos for delete to authenticated using (user_id = auth.uid() and rol <> 'dueno');

drop policy if exists rondas_all on public.rondas;
drop policy if exists rondas_sel on public.rondas;
drop policy if exists rondas_ins on public.rondas;
drop policy if exists rondas_upd on public.rondas;
drop policy if exists rondas_del on public.rondas;
create policy rondas_sel on public.rondas for select to authenticated using (public.tiene_permiso(est_code, 'ver_rondas'));
create policy rondas_ins on public.rondas for insert to authenticated with check (public.tiene_permiso(est_code, 'editar'));
create policy rondas_upd on public.rondas for update to authenticated using (public.tiene_permiso(est_code, 'editar')) with check (public.tiene_permiso(est_code, 'editar'));
create policy rondas_del on public.rondas for delete to authenticated using (public.tiene_permiso(est_code, 'editar'));

drop policy if exists costos_all on public.costos;
create policy costos_all on public.costos for all to authenticated
  using (public.tiene_permiso(est_code, 'ver_costos')) with check (public.tiene_permiso(est_code, 'ver_costos') and public.tiene_permiso(est_code, 'editar'));

-- ============ Permisos de Postgres ============
revoke all on public.establecimientos, public.accesos, public.rondas, public.costos, public.lecturas from anon;
revoke all on public.lecturas from authenticated;
grant select, insert on public.establecimientos to authenticated;
revoke update on public.establecimientos from authenticated;
grant update (data, updated_at) on public.establecimientos to authenticated;   -- "perms" solo vía guardar_permisos
grant select, delete on public.accesos to authenticated;
grant select, insert, update, delete on public.rondas to authenticated;
grant select, insert, update, delete on public.costos to authenticated;

do $$ declare f text; begin
  foreach f in array array['es_miembro(text)','mi_rol(text)','tiene_permiso(text,text)','mis_permisos(text)',
    'unirse(text,text)','asignar_rol(text,text,text)','quitar_miembro(text,text)','guardar_permisos(text,jsonb)','vista_basica(text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------- Notificaciones push ----------
-- Un registro por cada celular o navegador que activó las notificaciones.
create table if not exists public.push_subs (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  lang text not null default 'es',
  created_at timestamptz not null default now()
);
alter table public.push_subs enable row level security;
drop policy if exists push_propias on public.push_subs;
create policy push_propias on public.push_subs for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
