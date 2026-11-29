-- Financial deal records are visible only to management, sales and finance roles.
drop policy if exists "company members read dealbook deals" on public.dealbook_deals;
drop policy if exists "finance and sales read dealbook deals" on public.dealbook_deals;
create policy "finance and sales read dealbook deals" on public.dealbook_deals for select to authenticated
using(private.has_company_role(company_id,array['owner','admin','manager','sales','finance']));
drop policy if exists "company members read dealbook transactions" on public.dealbook_transactions;
drop policy if exists "finance and sales read dealbook transactions" on public.dealbook_transactions;
create policy "finance and sales read dealbook transactions" on public.dealbook_transactions for select to authenticated
using(private.has_company_role(company_id,array['owner','admin','manager','sales','finance']));
create or replace function private.write_dealbook_audit_event() returns trigger language plpgsql security definer set search_path = '' as $function$
declare v_row jsonb; v_old jsonb; v_company_id uuid; v_entity_id uuid; v_action text; v_metadata jsonb; v_changed text[]; v_metadata_key text;
begin
 if tg_op='DELETE' then v_row:=to_jsonb(old); v_action:='deleted';
 elsif tg_op='UPDATE' then v_row:=to_jsonb(new); v_old:=to_jsonb(old); v_action:='updated';
  select array_agg(k order by k) into v_changed from jsonb_object_keys(v_row) as x(k) where k not in ('updated_at') and v_row->k is distinct from v_old->k;
  if coalesce(array_length(v_changed,1),0)=0 then return new; end if;
 else v_row:=to_jsonb(new); v_action:='created'; end if;
 v_company_id:=nullif(v_row->>'company_id','')::uuid; v_entity_id:=nullif(v_row->>'id','')::uuid;
 v_metadata:=jsonb_build_object('table',tg_table_name);
 if v_changed is not null then v_metadata:=v_metadata||jsonb_build_object('changed_fields',to_jsonb(v_changed)); end if;
 foreach v_metadata_key in array array['reference_code','title','counterparty_name','source_type','status','deal_value','currency','transaction_type','amount','transaction_date'] loop
  if v_row?v_metadata_key then v_metadata:=v_metadata||jsonb_build_object(v_metadata_key,v_row->v_metadata_key); end if;
 end loop;
 insert into public.audit_events(actor_id,company_id,action,entity_type,entity_id,metadata) values(auth.uid(),v_company_id,v_action,tg_table_name,v_entity_id,v_metadata);
 if tg_op='DELETE' then return old; end if; return new;
end; $function$;
revoke all on function private.write_dealbook_audit_event() from public,anon,authenticated;
drop trigger if exists dealbook_deals_audit on public.dealbook_deals;
create trigger dealbook_deals_audit after insert or update or delete on public.dealbook_deals for each row execute function private.write_dealbook_audit_event();
drop trigger if exists dealbook_transactions_audit on public.dealbook_transactions;
create trigger dealbook_transactions_audit after insert or update or delete on public.dealbook_transactions for each row execute function private.write_dealbook_audit_event();
