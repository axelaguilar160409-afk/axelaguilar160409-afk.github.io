-- =====================================================================
-- CelulaRed - PEDIDOS y SEGUIMIENTO en SUPABASE (PostgreSQL)
-- Este script YA se aplicó en el proyecto (migración "celulared_pedidos_seguimiento").
-- Se incluye como documentación. Requiere las tablas "productos" y "mensajes"
-- de supabase_celulared.sql.
--
-- Cómo funciona:
--   * El botón "Comprar ahora" llama a crear_pedido(): valida, descuenta 1 pieza del
--     stock, guarda el pedido, genera el folio PD-AAAAMMDD-00001 y, si es a domicilio,
--     una cuenta aleatoria (ficticia) para el pago con tarjeta.
--   * La tienda actualiza el campo "estado" del pedido (Table Editor). Un trigger
--     pone la ubicación y guarda el historial en pedido_eventos.
--   * seguimiento.html llama a consultar_pedido(folio, celular): el cliente ve la
--     línea de tiempo. No es en tiempo real: se actualiza cuando la tienda cambia el estado.
-- =====================================================================

-- 1) Tablas
create table if not exists public.pedidos (
  id bigint primary key generated always as identity,
  folio text unique,
  producto_id bigint not null references public.productos(id),
  producto_nombre text not null,
  precio numeric not null,
  nombre text not null, celular text not null, correo text not null,
  entrega text not null check (entrega in ('domicilio','tienda')),
  calle text, colonia text, cp text, ciudad text,
  cuenta_pago text,
  estado text not null default 'recibido'
    check (estado in ('recibido','pago_confirmado','preparando','en_camino','listo_para_recoger','entregado','cancelado')),
  ubicacion text not null default 'Pedido registrado en la tienda',
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint pedidos_celular_chk check (celular ~ '^[0-9]{10}$'),
  constraint pedidos_cp_chk check (cp is null or cp ~ '^[0-9]{5}$'),
  constraint pedidos_domicilio_chk check (
    entrega <> 'domicilio' or (calle is not null and colonia is not null and cp is not null and ciudad is not null))
);
create table if not exists public.pedido_eventos (
  id bigint primary key generated always as identity,
  pedido_id bigint not null references public.pedidos(id) on delete cascade,
  estado text not null, ubicacion text not null,
  creado_en timestamptz not null default now()
);
create index if not exists idx_eventos_pedido on public.pedido_eventos (pedido_id, creado_en);
alter table public.pedidos enable row level security;
alter table public.pedido_eventos enable row level security;
revoke all on public.pedidos from anon, authenticated;
revoke all on public.pedido_eventos from anon, authenticated;

-- 2) Triggers: al cambiar "estado" se pone la ubicación y se guarda el historial
create or replace function public.pedido_antes_de_actualizar() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.estado is distinct from old.estado then
    if new.ubicacion is not distinct from old.ubicacion then
      new.ubicacion := case new.estado
        when 'recibido'           then 'Pedido registrado en la tienda'
        when 'pago_confirmado'    then 'Pago confirmado'
        when 'preparando'         then 'Preparando tu pedido en la tienda'
        when 'en_camino'          then 'En ruta de entrega a tu domicilio'
        when 'listo_para_recoger' then 'Listo para recoger en la tienda'
        when 'entregado'          then 'Entregado'
        when 'cancelado'          then 'Pedido cancelado'
      end;
    end if;
    new.actualizado_en := now();
  end if;
  return new;
end $$;
create or replace function public.pedido_despues_de_actualizar() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.estado is distinct from old.estado then
    insert into public.pedido_eventos (pedido_id, estado, ubicacion) values (new.id, new.estado, new.ubicacion);
  end if;
  return new;
end $$;
drop trigger if exists trg_pedido_antes on public.pedidos;
create trigger trg_pedido_antes before update on public.pedidos for each row execute function public.pedido_antes_de_actualizar();
drop trigger if exists trg_pedido_despues on public.pedidos;
create trigger trg_pedido_despues after update on public.pedidos for each row execute function public.pedido_despues_de_actualizar();

-- 3) crear_pedido: el precio y las existencias se toman de la base de datos, nunca del navegador
create or replace function public.crear_pedido(
  p_producto_id bigint, p_nombre text, p_celular text, p_correo text, p_entrega text,
  p_calle text default null, p_colonia text default null, p_cp text default null, p_ciudad text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_prod public.productos%rowtype; v_id bigint; v_folio text; v_cuenta text := null; v_dom boolean; v_err text := '';
begin
  p_nombre := btrim(coalesce(p_nombre,'')); p_celular := btrim(coalesce(p_celular,''));
  p_correo := btrim(coalesce(p_correo,'')); p_entrega := btrim(coalesce(p_entrega,''));
  p_calle := nullif(btrim(coalesce(p_calle,'')),''); p_colonia := nullif(btrim(coalesce(p_colonia,'')),'');
  p_cp := nullif(btrim(coalesce(p_cp,'')),''); p_ciudad := nullif(btrim(coalesce(p_ciudad,'')),'');
  v_dom := (p_entrega = 'domicilio');

  if char_length(p_nombre) < 5 or char_length(p_nombre) > 60 or p_nombre !~ '^[A-Za-zÁÉÍÓÚáéíóúÑñÜü ]+$' then v_err := v_err || 'Nombre no válido. '; end if;
  if p_celular !~ '^[0-9]{10}$' then v_err := v_err || 'El celular debe tener 10 dígitos. '; end if;
  if p_correo !~ '^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$' or char_length(p_correo) > 120 then v_err := v_err || 'Correo no válido. '; end if;
  if p_entrega not in ('domicilio','tienda') then v_err := v_err || 'Modo de entrega no válido. '; end if;
  if v_dom then
    if p_calle   is null or char_length(p_calle)   not between 5 and 80 then v_err := v_err || 'La calle y el número deben tener entre 5 y 80 caracteres. '; end if;
    if p_colonia is null or char_length(p_colonia) not between 3 and 60 then v_err := v_err || 'La colonia debe tener entre 3 y 60 caracteres. '; end if;
    if p_cp      is null or p_cp !~ '^[0-9]{5}$' then v_err := v_err || 'El código postal debe tener 5 dígitos. '; end if;
    if p_ciudad  is null or char_length(p_ciudad)  not between 3 and 60 then v_err := v_err || 'La ciudad debe tener entre 3 y 60 caracteres. '; end if;
  end if;
  if v_err <> '' then return jsonb_build_object('ok', false, 'error', btrim(v_err)); end if;

  -- Se bloquea la fila del producto para que dos compras simultáneas no vendan la misma pieza
  select * into v_prod from public.productos where id = p_producto_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'El producto no existe.'); end if;
  if v_prod.stock < 1 then return jsonb_build_object('ok', false, 'error', 'Este modelo se agotó. Elige otro o contáctanos.'); end if;
  update public.productos set stock = stock - 1 where id = v_prod.id;

  if v_dom then   -- cuenta aleatoria y ficticia de 10 dígitos (pago con tarjeta simulado)
    v_cuenta := (1 + floor(random() * 9))::int::text || lpad(floor(random() * 1000000000)::bigint::text, 9, '0');
  end if;

  insert into public.pedidos (producto_id, producto_nombre, precio, nombre, celular, correo, entrega, calle, colonia, cp, ciudad, cuenta_pago)
  values (v_prod.id, v_prod.nombre, v_prod.precio, p_nombre, p_celular, p_correo, p_entrega,
          case when v_dom then p_calle end, case when v_dom then p_colonia end,
          case when v_dom then p_cp end, case when v_dom then p_ciudad end, v_cuenta)
  returning id into v_id;

  v_folio := 'PD-' || to_char(now() at time zone 'America/Mexico_City', 'YYYYMMDD') || '-' || lpad(v_id::text, 5, '0');
  update public.pedidos set folio = v_folio where id = v_id;
  insert into public.pedido_eventos (pedido_id, estado, ubicacion) values (v_id, 'recibido', 'Pedido registrado en la tienda');

  return jsonb_build_object('ok', true, 'folio', v_folio, 'cuenta', v_cuenta,
                            'producto', v_prod.nombre, 'total', v_prod.precio, 'entrega', p_entrega);
end $$;

-- 4) consultar_pedido: hace falta el folio Y el celular con el que se compró
create or replace function public.consultar_pedido(p_folio text, p_celular text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.pedidos%rowtype; v_eventos jsonb;
begin
  select * into v from public.pedidos
   where folio = upper(btrim(coalesce(p_folio,''))) and celular = btrim(coalesce(p_celular,''));
  if not found then
    return jsonb_build_object('ok', false, 'error', 'No encontramos un pedido con ese folio y celular. Revisa los datos.');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('estado', e.estado, 'ubicacion', e.ubicacion, 'fecha', e.creado_en) order by e.creado_en, e.id), '[]'::jsonb)
    into v_eventos from public.pedido_eventos e where e.pedido_id = v.id;
  return jsonb_build_object('ok', true, 'folio', v.folio, 'producto', v.producto_nombre, 'total', v.precio,
    'entrega', v.entrega, 'estado', v.estado, 'ubicacion', v.ubicacion,
    'creado', v.creado_en, 'actualizado', v.actualizado_en, 'eventos', v_eventos);
end $$;

-- 5) Permisos: el público solo puede ejecutar las dos funciones
revoke all on function public.crear_pedido(bigint,text,text,text,text,text,text,text,text) from public;
revoke all on function public.consultar_pedido(text,text) from public;
grant execute on function public.crear_pedido(bigint,text,text,text,text,text,text,text,text) to anon, authenticated;
grant execute on function public.consultar_pedido(text,text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- PARA LA DEMOSTRACIÓN: avanzar un pedido (también se puede editar "estado" en Table Editor)
--   update public.pedidos set estado = 'pago_confirmado' where folio = 'PD-AAAAMMDD-00001';
--   update public.pedidos set estado = 'preparando'      where folio = 'PD-AAAAMMDD-00001';
--   update public.pedidos set estado = 'en_camino'       where folio = 'PD-AAAAMMDD-00001';
--   update public.pedidos set estado = 'entregado'       where folio = 'PD-AAAAMMDD-00001';
-- ---------------------------------------------------------------------
