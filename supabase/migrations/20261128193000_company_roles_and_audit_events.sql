-- Role-aware writes and append-only company activity records.
create or replace function private.has_company_role(p_company_id uuid, p_roles text[])
returns boolean language sql stable security definer set search_path = ''
as $function$
  select exists (select 1 from public.company_members m
    where m.company_id=p_company_id and m.user_id=(select auth.uid())
      and m.status='active' and m.role=any(p_roles));
$function$;
revoke all on function private.has_company_role(uuid,text[]) from public,anon;
grant execute on function private.has_company_role(uuid,text[]) to authenticated;

drop policy if exists "company managers invite standard roles" on public.company_members;
create policy "company managers invite standard roles" on public.company_members for insert to authenticated
with check (private.can_manage_company(company_id) and role in ('sales','finance','member','viewer'));
drop policy if exists "company managers update standard memberships" on public.company_members;
create policy "company managers update standard memberships" on public.company_members for update to authenticated
using (private.can_manage_company(company_id) and role in ('sales','finance','member','viewer'))
with check (private.can_manage_company(company_id) and role in ('sales','finance','member','viewer'));

drop policy if exists "sales and managers create listings" on public.listings;
create policy "sales and managers create listings" on public.listings for insert to authenticated
with check (created_by=auth.uid() and private.has_company_role(company_id,array['owner','admin','manager','sales']) and status in ('draft','pending_review'));
drop policy if exists "sales and managers create rfqs" on public.rfqs;
create policy "sales and managers create rfqs" on public.rfqs for insert to authenticated
with check (created_by=auth.uid() and private.has_company_role(buyer_company_id,array['owner','admin','manager','sales']));
drop policy if exists "sales and managers submit quotes" on public.quotes;
create policy "sales and managers submit quotes" on public.quotes for insert to authenticated
with check (created_by=auth.uid() and status='submitted'
  and private.has_company_role(supplier_company_id,array['owner','admin','manager','sales'])
  and exists (select 1 from public.rfqs r where r.id=quotes.rfq_id
    and r.status in ('open','under_review')
    and (r.visibility='public' or exists (select 1 from public.rfq_invitations i where i.rfq_id=r.id and i.company_id=quotes.supplier_company_id))));

drop policy if exists "conversation participants insert" on public.conversations;
drop policy if exists "company members create conversations" on public.conversations;
drop policy if exists "order parties insert events" on public.order_events;
drop policy if exists "company members create order events" on public.order_events;
drop policy if exists "operational company roles send messages" on public.messages;
create policy "operational company roles send messages" on public.messages for insert to authenticated
with check (sender_id=auth.uid()
  and private.has_company_role(sender_company_id,array['owner','admin','manager','sales','finance','member'])
  and exists (select 1 from public.conversations c where c.id=messages.conversation_id
    and (c.company_one_id=messages.sender_company_id or c.company_two_id=messages.sender_company_id)
    and (private.is_company_member(c.company_one_id) or private.is_company_member(c.company_two_id))));

drop policy if exists "buyer managers and sales review completed orders" on public.reviews;
create policy "buyer managers and sales review completed orders" on public.reviews for insert to authenticated
with check (private.has_company_role(reviewer_company_id,array['owner','admin','manager','sales'])
  and exists (select 1 from public.orders o where o.id=reviews.order_id and o.status='completed'
    and o.buyer_company_id=reviews.reviewer_company_id and o.supplier_company_id=reviews.subject_company_id));
drop policy if exists "company managers submit verification" on public.verification_documents;
create policy "company managers submit verification" on public.verification_documents for insert to authenticated
with check (uploaded_by=auth.uid() and status='pending' and private.can_manage_company(company_id));

alter table public.audit_events add column if not exists company_id uuid references public.companies(id) on delete cascade;
create index if not exists audit_events_company_created_idx on public.audit_events(company_id,created_at desc);
create index if not exists audit_events_entity_idx on public.audit_events(entity_type,entity_id,created_at desc);
alter table public.audit_events enable row level security;
drop policy if exists "platform admins read audit events" on public.audit_events;
drop policy if exists "company managers read audit events" on public.audit_events;
create policy "platform admins read audit events" on public.audit_events for select to authenticated using (private.is_platform_admin());
create policy "company managers read audit events" on public.audit_events for select to authenticated using (private.can_manage_company(company_id));
revoke insert,update,delete,truncate,references,trigger on public.audit_events from anon,authenticated;
grant select on public.audit_events to authenticated;

create or replace function private.write_company_audit_event()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare
  v_new jsonb; v_old jsonb; v_row jsonb; v_company_ids uuid[] := array[]::uuid[];
  v_company_id uuid; v_actor uuid; v_action text; v_entity_id uuid; v_changed text[];
  v_metadata jsonb := '{}'::jsonb; v_key text;
  v_safe_keys text[] := array['legal_name','trading_name','business_type','country_code','province','city','website','verification_status','is_active','role','status','document_type','category','title','visibility','amount','currency','lead_time_days','validity_until','display_order','caption'];
begin
  if tg_op='INSERT' then v_new:=to_jsonb(new); v_row:=v_new; v_action:='created';
  elsif tg_op='UPDATE' then
    v_new:=to_jsonb(new); v_old:=to_jsonb(old); v_row:=v_new; v_action:='updated';
    select array_agg(k order by k) into v_changed from jsonb_object_keys(v_new) as x(k)
      where k not in ('updated_at') and v_new->k is distinct from v_old->k;
    if coalesce(array_length(v_changed,1),0)=0 then return new; end if;
  else v_old:=to_jsonb(old); v_row:=v_old; v_action:='deleted'; end if;
  v_actor:=auth.uid();
  if v_actor is null then begin v_actor:=nullif(v_row->>'invited_by','')::uuid; exception when others then v_actor:=null; end; end if;
  begin v_entity_id:=nullif(v_row->>'id','')::uuid; exception when others then v_entity_id:=null; end;
  if tg_table_name='companies' then v_company_ids:=array[v_entity_id];
  elsif tg_table_name in ('company_members','company_media','verification_documents','listings') then
    begin v_company_ids:=array[nullif(v_row->>'company_id','')::uuid]; exception when others then v_company_ids:=array[]::uuid[]; end;
  elsif tg_table_name='rfqs' then
    begin v_company_ids:=array[nullif(v_row->>'buyer_company_id','')::uuid]; exception when others then v_company_ids:=array[]::uuid[]; end;
  elsif tg_table_name='quotes' then
    begin select array_remove(array[nullif(v_row->>'supplier_company_id','')::uuid,r.buyer_company_id],null) into v_company_ids from public.rfqs r where r.id=nullif(v_row->>'rfq_id','')::uuid; exception when others then v_company_ids:=array[]::uuid[]; end;
  elsif tg_table_name='orders' then
    begin v_company_ids:=array_remove(array[nullif(v_row->>'buyer_company_id','')::uuid,nullif(v_row->>'supplier_company_id','')::uuid],null); exception when others then v_company_ids:=array[]::uuid[]; end;
  end if;
  foreach v_company_id in array coalesce(v_company_ids,array[]::uuid[]) loop
    if v_company_id is null then continue; end if;
    v_metadata:=jsonb_build_object('table',tg_table_name);
    if v_changed is not null then v_metadata:=v_metadata||jsonb_build_object('changed_fields',to_jsonb(v_changed)); end if;
    foreach v_key in array v_safe_keys loop if v_row?v_key then v_metadata:=v_metadata||jsonb_build_object(v_key,v_row->v_key); end if; end loop;
    insert into public.audit_events(actor_id,company_id,action,entity_type,entity_id,metadata)
      values(v_actor,v_company_id,v_action,tg_table_name,v_entity_id,v_metadata);
  end loop;
  if tg_op='DELETE' then return old; end if; return new;
end;
$function$;
revoke all on function private.write_company_audit_event() from public,anon,authenticated;

drop trigger if exists audit_companies_changes on public.companies;
create trigger audit_companies_changes after insert or update or delete on public.companies for each row execute function private.write_company_audit_event();
drop trigger if exists audit_company_members_changes on public.company_members;
create trigger audit_company_members_changes after insert or update or delete on public.company_members for each row execute function private.write_company_audit_event();
drop trigger if exists audit_company_media_changes on public.company_media;
create trigger audit_company_media_changes after insert or update or delete on public.company_media for each row execute function private.write_company_audit_event();
drop trigger if exists audit_verification_documents_changes on public.verification_documents;
create trigger audit_verification_documents_changes after insert or update or delete on public.verification_documents for each row execute function private.write_company_audit_event();
drop trigger if exists audit_listings_changes on public.listings;
create trigger audit_listings_changes after insert or update or delete on public.listings for each row execute function private.write_company_audit_event();
drop trigger if exists audit_rfqs_changes on public.rfqs;
create trigger audit_rfqs_changes after insert or update or delete on public.rfqs for each row execute function private.write_company_audit_event();
drop trigger if exists audit_quotes_changes on public.quotes;
create trigger audit_quotes_changes after insert or update or delete on public.quotes for each row execute function private.write_company_audit_event();
drop trigger if exists audit_orders_changes on public.orders;
create trigger audit_orders_changes after insert or update or delete on public.orders for each row execute function private.write_company_audit_event();
