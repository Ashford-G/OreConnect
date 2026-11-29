create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = ''
as $function$ select private.is_platform_admin(); $function$;
revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

create or replace function private.list_company_audit_events(p_company_id uuid)
returns table (id bigint, actor_id uuid, actor_name text, action text, entity_type text, entity_id uuid, metadata jsonb, created_at timestamptz)
language sql stable security definer set search_path = ''
as $function$
  select ae.id, ae.actor_id, p.full_name, ae.action, ae.entity_type, ae.entity_id, ae.metadata, ae.created_at
  from public.audit_events ae left join public.profiles p on p.id = ae.actor_id
  where ae.company_id = p_company_id
    and (private.can_manage_company(p_company_id) or private.is_platform_admin())
  order by ae.created_at desc limit 100;
$function$;
revoke all on function private.list_company_audit_events(uuid) from public, anon;
grant execute on function private.list_company_audit_events(uuid) to authenticated;

create or replace function public.list_company_audit_events(p_company_id uuid)
returns table (id bigint, actor_id uuid, actor_name text, action text, entity_type text, entity_id uuid, metadata jsonb, created_at timestamptz)
language sql stable security invoker set search_path = ''
as $function$ select * from private.list_company_audit_events(p_company_id); $function$;
revoke all on function public.list_company_audit_events(uuid) from public, anon;
grant execute on function public.list_company_audit_events(uuid) to authenticated;

create or replace function public.submit_company_verification(p_company_id uuid)
returns public.companies language plpgsql security definer set search_path = ''
as $function$
declare v_company public.companies;
begin
  if auth.uid() is null or not private.can_manage_company(p_company_id) then
    raise exception 'Only an active company manager can submit verification';
  end if;
  if not exists (select 1 from public.verification_documents vd where vd.company_id = p_company_id and vd.status = 'pending') then
    raise exception 'Upload at least one verification document before submitting';
  end if;
  update public.companies set verification_status = 'pending', updated_at = now()
  where id = p_company_id returning * into v_company;
  return v_company;
end;
$function$;
revoke all on function public.submit_company_verification(uuid) from public, anon;
grant execute on function public.submit_company_verification(uuid) to authenticated;

create or replace function public.list_visible_company_contacts(p_company_ids uuid[])
returns table (company_id uuid, contact_person text, contact_email text, phone text, whatsapp text)
language sql stable security definer set search_path = ''
as $function$
  select cp.company_id, cp.contact_person, cp.contact_email, cp.phone, cp.whatsapp
  from public.company_private cp
  where cp.company_id = any(coalesce(p_company_ids,array[]::uuid[]))
    and (
      cp.contact_visibility = 'public'
      or (cp.contact_visibility = 'verified_members' and exists (
        select 1 from public.company_members m join public.companies c on c.id=m.company_id
        where m.user_id=(select auth.uid()) and m.status='active' and c.verification_status='verified'
      ))
      or private.is_company_member(cp.company_id)
      or private.is_platform_admin()
    );
$function$;
revoke all on function public.list_visible_company_contacts(uuid[]) from public;
grant execute on function public.list_visible_company_contacts(uuid[]) to anon,authenticated;
