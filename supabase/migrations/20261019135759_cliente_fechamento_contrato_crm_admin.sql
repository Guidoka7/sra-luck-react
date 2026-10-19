alter table public.clientes add column if not exists data_fechamento_contrato date;
alter table public.clientes add column if not exists origem_data_fechamento text;
create index if not exists clientes_data_fechamento_contrato_idx on public.clientes(data_fechamento_contrato);

create or replace function public.sra_fechamento_crm(s jsonb,p jsonb) returns date
language plpgsql stable set search_path=pg_catalog,public as $$
declare v text; d date;
begin
 v:=case when s is not null and s not in ('null'::jsonb,'{}'::jsonb) then s->>'closed_at' else p->>'closed_at' end;
 if v is null or v !~ '^\d{4}-\d{2}-\d{2}($|T| )' then return null; end if;
 begin
  if v ~ '^\d{4}-\d{2}-\d{2}$' then d:=v::date;
  else d:=(v::timestamptz at time zone 'America/Sao_Paulo')::date; end if;
 exception when others then return null; end;
 if d>(now() at time zone 'America/Sao_Paulo')::date then return null; end if;
 return d;
end $$;

create or replace function public.sra_cliente_fechamento_normalizar() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
declare d date; n integer;
begin
 select min(f),count(distinct f) into d,n from (
  select public.sra_fechamento_crm(v.rd_snapshot,v.payload_original) f
  from public.novas_vendas v where v.cliente_id=new.id and v.rd_station_id is not null
 ) dates;
 if n=1 then new.data_fechamento_contrato:=d;new.origem_data_fechamento:='crm';
 elsif n>1 or new.origem_data_fechamento='crm' then new.data_fechamento_contrato:=null;new.origem_data_fechamento:=null;
 end if;
 if new.data_fechamento_contrato is not null then
  if new.data_fechamento_contrato>(now() at time zone 'America/Sao_Paulo')::date then raise exception 'Data de fechamento não pode ser futura';end if;
  if new.origem_data_fechamento is distinct from 'crm' then new.origem_data_fechamento:='admin';end if;
 else new.origem_data_fechamento:=null;end if;
 return new;
end $$;
drop trigger if exists sra_cliente_fechamento_normalizar on public.clientes;
create trigger sra_cliente_fechamento_normalizar before insert or update of data_fechamento_contrato,origem_data_fechamento on public.clientes for each row execute function public.sra_cliente_fechamento_normalizar();

create or replace function public.sra_venda_fechamento_sincronizar() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
begin
 if tg_op in ('UPDATE','DELETE') and old.cliente_id is not null then
  update public.clientes set data_fechamento_contrato=data_fechamento_contrato where id=old.cliente_id;
 end if;
 if tg_op in ('INSERT','UPDATE') and new.cliente_id is not null then
  update public.clientes set data_fechamento_contrato=data_fechamento_contrato where id=new.cliente_id;
 end if;
 return null;
end $$;
drop trigger if exists sra_venda_fechamento_sincronizar on public.novas_vendas;
create trigger sra_venda_fechamento_sincronizar after insert or update of rd_snapshot,payload_original,cliente_id or delete on public.novas_vendas for each row execute function public.sra_venda_fechamento_sincronizar();
revoke all on function public.sra_fechamento_crm(jsonb,jsonb),public.sra_cliente_fechamento_normalizar(),public.sra_venda_fechamento_sincronizar() from public,anon,authenticated;
grant execute on function public.sra_fechamento_crm(jsonb,jsonb),public.sra_cliente_fechamento_normalizar(),public.sra_venda_fechamento_sincronizar() to service_role;
update public.clientes set data_fechamento_contrato=data_fechamento_contrato where id in(select cliente_id from public.novas_vendas where cliente_id is not null);
