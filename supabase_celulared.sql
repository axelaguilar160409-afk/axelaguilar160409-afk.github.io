-- =====================================================================
-- CelulaRed - Base de datos en SUPABASE (PostgreSQL)
-- Este script YA se aplicó en el proyecto de Supabase (migración
-- "celulared_folio_domicilio_cuenta_rpc"). Se incluye como documentación
-- y para poder recrear la base en otro proyecto (Supabase > SQL Editor > Run).
-- Requiere que existan las tablas "mensajes" y "productos" (ver abajo).
-- =====================================================================

-- Tablas base (si el proyecto es nuevo)
create table if not exists public.mensajes (
  id bigint primary key generated always as identity,
  nombre text not null, celular text not null, correo text not null,
  asunto text not null, entrega text not null, mensaje text not null,
  creado_en timestamptz default now()
);
create table if not exists public.productos (
  id bigint primary key generated always as identity,
  nombre text not null, pantalla text, memoria text, camara text, bateria text,
  precio numeric not null, stock int not null default 0, imagen text
);
alter table public.mensajes enable row level security;
alter table public.productos enable row level security;

-- 1) Columnas del folio, domicilio, cuenta de pago y estado de atención
alter table public.mensajes
  add column if not exists folio text,
  add column if not exists calle text,
  add column if not exists colonia text,
  add column if not exists cp text,
  add column if not exists ciudad text,
  add column if not exists cuenta_pago text,
  add column if not exists atendido boolean not null default false;
create unique index if not exists uq_mensajes_folio on public.mensajes (folio);

-- 2) Reglas en la base de datos (defensa extra además del JS y de la función)
alter table public.mensajes
  add constraint mensajes_celular_chk check (celular ~ '^[0-9]{10}$'),
  add constraint mensajes_asunto_chk  check (asunto in ('cotizacion','apartado','pedido','otro')),
  add constraint mensajes_entrega_chk check (entrega in ('domicilio','tienda')),
  add constraint mensajes_mensaje_chk check (char_length(mensaje) between 10 and 500),
  add constraint mensajes_cp_chk      check (cp is null or cp ~ '^[0-9]{5}$'),
  add constraint mensajes_domicilio_chk check (
    entrega <> 'domicilio' or (calle is not null and colonia is not null and cp is not null and ciudad is not null));

-- 3) Función registrar_mensaje: valida, guarda, genera folio y cuenta aleatoria (solo a domicilio)
create or replace function public.registrar_mensaje(
  p_nombre text, p_celular text, p_correo text, p_asunto text, p_entrega text, p_mensaje text,
  p_calle text default null, p_colonia text default null, p_cp text default null, p_ciudad text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id bigint; v_folio text; v_cuenta text := null; v_dom boolean; v_err text := '';
begin
  p_nombre := btrim(coalesce(p_nombre,'')); p_celular := btrim(coalesce(p_celular,''));
  p_correo := btrim(coalesce(p_correo,'')); p_asunto := btrim(coalesce(p_asunto,''));
  p_entrega := btrim(coalesce(p_entrega,'')); p_mensaje := btrim(coalesce(p_mensaje,''));
  p_calle := nullif(btrim(coalesce(p_calle,'')),''); p_colonia := nullif(btrim(coalesce(p_colonia,'')),'');
  p_cp := nullif(btrim(coalesce(p_cp,'')),''); p_ciudad := nullif(btrim(coalesce(p_ciudad,'')),'');
  v_dom := (p_entrega = 'domicilio');

  if char_length(p_nombre) < 5 or char_length(p_nombre) > 60 or p_nombre !~ '^[A-Za-zÁÉÍÓÚáéíóúÑñÜü ]+$' then v_err := v_err || 'Nombre no válido. '; end if;
  if p_celular !~ '^[0-9]{10}$' then v_err := v_err || 'El celular debe tener 10 dígitos. '; end if;
  if p_correo !~ '^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$' or char_length(p_correo) > 120 then v_err := v_err || 'Correo no válido. '; end if;
  if p_asunto not in ('cotizacion','apartado','pedido','otro') then v_err := v_err || 'Asunto no válido. '; end if;
  if p_entrega not in ('domicilio','tienda') then v_err := v_err || 'Modo de entrega no válido. '; end if;
  if char_length(p_mensaje) < 10 or char_length(p_mensaje) > 500 then v_err := v_err || 'El mensaje debe tener entre 10 y 500 caracteres. '; end if;
  if v_dom then
    if p_calle   is null or char_length(p_calle)   not between 5 and 80 then v_err := v_err || 'La calle y el número deben tener entre 5 y 80 caracteres. '; end if;
    if p_colonia is null or char_length(p_colonia) not between 3 and 60 then v_err := v_err || 'La colonia debe tener entre 3 y 60 caracteres. '; end if;
    if p_cp      is null or p_cp !~ '^[0-9]{5}$' then v_err := v_err || 'El código postal debe tener 5 dígitos. '; end if;
    if p_ciudad  is null or char_length(p_ciudad)  not between 3 and 60 then v_err := v_err || 'La ciudad debe tener entre 3 y 60 caracteres. '; end if;
  end if;
  if v_err <> '' then return jsonb_build_object('ok', false, 'error', btrim(v_err)); end if;

  -- Número de cuenta aleatorio y ficticio de 10 dígitos (solo entrega a domicilio)
  if v_dom then
    v_cuenta := (1 + floor(random() * 9))::int::text || lpad(floor(random() * 1000000000)::bigint::text, 9, '0');
  end if;

  insert into public.mensajes (nombre, celular, correo, asunto, entrega, mensaje, calle, colonia, cp, ciudad, cuenta_pago)
  values (p_nombre, p_celular, p_correo, p_asunto, p_entrega, p_mensaje,
          case when v_dom then p_calle end, case when v_dom then p_colonia end,
          case when v_dom then p_cp end, case when v_dom then p_ciudad end, v_cuenta)
  returning id into v_id;

  -- Folio: CR-AAAAMMDD-00001 (fecha en hora de México + id del registro)
  v_folio := 'CR-' || to_char(now() at time zone 'America/Mexico_City', 'YYYYMMDD') || '-' || lpad(v_id::text, 5, '0');
  update public.mensajes set folio = v_folio where id = v_id;

  return jsonb_build_object('ok', true, 'folio', v_folio, 'cuenta', v_cuenta);
end;
$$;

-- 4) Permisos: el público SOLO puede ejecutar la función (no toca la tabla directamente)
revoke all on function public.registrar_mensaje(text,text,text,text,text,text,text,text,text,text) from public;
grant execute on function public.registrar_mensaje(text,text,text,text,text,text,text,text,text,text) to anon, authenticated;
revoke all on public.mensajes from anon, authenticated;

-- 5) Catálogo: el público solo puede LEER productos
drop policy if exists "Cualquiera puede ver productos" on public.productos;
create policy "Cualquiera puede ver productos" on public.productos for select to anon, authenticated using (true);
revoke all on public.productos from anon, authenticated;
grant select on public.productos to anon, authenticated;
