create or replace function private.accept_company_invitation(p_company_id uuid)
returns public.company_members
language plpgsql security definer set search_path = ''
as $function$
declare v_membership public.company_members;
begin
  if auth.uid() is null then raise exception 'Sign in is required to accept a company invitation'; end if;
  select * into v_membership from public.company_members
  where company_id=p_company_id and user_id=auth.uid() and status='invited' for update;
  if not found then raise exception 'No pending invitation exists for this account and company'; end if;
  update public.company_members set status='active'
  where id=v_membership.id and user_id=auth.uid() and status='invited'
  returning * into v_membership;
  return v_membership;
end;
$function$;
revoke all on function private.accept_company_invitation(uuid) from public,anon;
grant execute on function private.accept_company_invitation(uuid) to authenticated;

create or replace function public.accept_company_invitation(p_company_id uuid)
returns public.company_members
language sql security invoker set search_path = ''
as $function$ select private.accept_company_invitation(p_company_id); $function$;
revoke all on function public.accept_company_invitation(uuid) from public,anon;
grant execute on function public.accept_company_invitation(uuid) to authenticated;
