create or replace function private.start_company_conversation(
  p_my_company_id uuid, p_other_company_id uuid, p_listing_id uuid default null
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_conversation_id uuid;
  v_listing_company_id uuid;
  v_my_active boolean;
  v_other_active boolean;
  v_lock_key text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_my_company_id is null or p_other_company_id is null or p_my_company_id = p_other_company_id then
    raise exception 'Select two different companies';
  end if;
  if not private.has_company_role(p_my_company_id,array['owner','admin','manager','sales','finance','member']) then
    raise exception 'Your company role does not allow starting conversations';
  end if;
  select is_active into v_my_active from public.companies where id=p_my_company_id;
  select is_active into v_other_active from public.companies where id=p_other_company_id;
  if coalesce(v_my_active,false) is not true then raise exception 'Your company workspace is inactive'; end if;
  if coalesce(v_other_active,false) is not true then raise exception 'This company is not currently available'; end if;
  if p_listing_id is not null then
    select company_id into v_listing_company_id from public.listings where id=p_listing_id and status='published';
    if v_listing_company_id is null then raise exception 'This listing is no longer available'; end if;
    if v_listing_company_id <> p_other_company_id then raise exception 'The selected listing does not belong to this company'; end if;
  end if;
  v_lock_key := least(p_my_company_id::text,p_other_company_id::text)||':'||
    greatest(p_my_company_id::text,p_other_company_id::text)||':'||coalesce(p_listing_id::text,'direct');
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_lock_key,0));
  select id into v_conversation_id from public.conversations
   where rfq_id is null and listing_id is not distinct from p_listing_id
     and ((company_one_id=p_my_company_id and company_two_id=p_other_company_id)
       or (company_one_id=p_other_company_id and company_two_id=p_my_company_id))
   order by created_at desc limit 1;
  if v_conversation_id is not null then return v_conversation_id; end if;
  insert into public.conversations(rfq_id,listing_id,company_one_id,company_two_id,created_by)
  values(null,p_listing_id,p_my_company_id,p_other_company_id,auth.uid())
  returning id into v_conversation_id;
  return v_conversation_id;
end;
$$;

create or replace function public.start_company_conversation(
  p_my_company_id uuid, p_other_company_id uuid, p_listing_id uuid default null
)
returns uuid language sql security invoker set search_path = ''
as $$ select private.start_company_conversation(p_my_company_id,p_other_company_id,p_listing_id); $$;

revoke all on function private.start_company_conversation(uuid,uuid,uuid) from public,anon;
grant execute on function private.start_company_conversation(uuid,uuid,uuid) to authenticated;
revoke all on function public.start_company_conversation(uuid,uuid,uuid) from public,anon;
grant execute on function public.start_company_conversation(uuid,uuid,uuid) to authenticated;
