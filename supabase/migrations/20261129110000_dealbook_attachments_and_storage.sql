create table if not exists public.dealbook_attachments (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.companies(id) on delete cascade,
 deal_id uuid not null,
 transaction_id uuid null references public.dealbook_transactions(id) on delete set null,
 storage_path text not null unique,
 file_name text not null,
 mime_type text not null,
 size_bytes bigint not null check(size_bytes > 0 and size_bytes <= 10485760),
 uploaded_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 constraint dealbook_attachment_deal_company_fk foreign key(deal_id,company_id) references public.dealbook_deals(id,company_id) on delete cascade
);
create index if not exists dealbook_attachments_deal_idx on public.dealbook_attachments(deal_id,created_at desc);
alter table public.dealbook_attachments enable row level security;
drop policy if exists "finance and sales read dealbook attachments" on public.dealbook_attachments;
create policy "finance and sales read dealbook attachments" on public.dealbook_attachments for select to authenticated using(private.has_company_role(company_id,array['owner','admin','manager','sales','finance']));
drop policy if exists "finance and sales add dealbook attachments" on public.dealbook_attachments;
create policy "finance and sales add dealbook attachments" on public.dealbook_attachments for insert to authenticated with check(uploaded_by=auth.uid() and private.has_company_role(company_id,array['owner','admin','manager','sales','finance']));
drop policy if exists "finance and managers delete dealbook attachments" on public.dealbook_attachments;
create policy "finance and managers delete dealbook attachments" on public.dealbook_attachments for delete to authenticated using(private.has_company_role(company_id,array['owner','admin','manager','finance']));
grant select,insert,delete on public.dealbook_attachments to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('dealbook-documents','dealbook-documents',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp']) on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "dealbook documents read by finance roles" on storage.objects;
create policy "dealbook documents read by finance roles" on storage.objects for select to authenticated using(bucket_id='dealbook-documents' and exists(select 1 from public.dealbook_attachments a where a.storage_path=name and private.has_company_role(a.company_id,array['owner','admin','manager','sales','finance'])));
drop policy if exists "dealbook documents upload by finance roles" on storage.objects;
create policy "dealbook documents upload by finance roles" on storage.objects for insert to authenticated with check(bucket_id='dealbook-documents' and (storage.foldername(name))[3]=auth.uid()::text and exists(select 1 from public.dealbook_deals d where d.company_id::text=(storage.foldername(name))[1] and d.id::text=(storage.foldername(name))[2] and private.has_company_role(d.company_id,array['owner','admin','manager','sales','finance'])));
drop policy if exists "dealbook documents delete by finance roles" on storage.objects;
create policy "dealbook documents delete by finance roles" on storage.objects for delete to authenticated using(bucket_id='dealbook-documents' and exists(select 1 from public.dealbook_attachments a where a.storage_path=name and private.has_company_role(a.company_id,array['owner','admin','manager','finance'])));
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
 foreach v_metadata_key in array array['reference_code','title','counterparty_name','source_type','status','deal_value','currency','transaction_type','amount','transaction_date','file_name'] loop
  if v_row?v_metadata_key then v_metadata:=v_metadata||jsonb_build_object(v_metadata_key,v_row->v_metadata_key); end if;
 end loop;
 insert into public.audit_events(actor_id,company_id,action,entity_type,entity_id,metadata) values(auth.uid(),v_company_id,v_action,tg_table_name,v_entity_id,v_metadata);
 if tg_op='DELETE' then return old; end if; return new;
end; $function$;
drop trigger if exists dealbook_attachments_audit on public.dealbook_attachments;
create trigger dealbook_attachments_audit after insert or delete on public.dealbook_attachments for each row execute function private.write_dealbook_audit_event();
