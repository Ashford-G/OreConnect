create or replace function private.list_company_members(p_company_id uuid)
returns table (
  id uuid, company_id uuid, user_id uuid, role text, status text,
  created_at timestamptz, full_name text, avatar_path text
)
language sql stable security definer set search_path = ''
as $$
  select cm.id, cm.company_id, cm.user_id, cm.role, cm.status, cm.created_at,
         p.full_name, p.avatar_path
  from public.company_members cm
  left join public.profiles p on p.id = cm.user_id
  where cm.company_id = p_company_id
    and (private.is_company_member(p_company_id) or private.is_platform_admin())
  order by case when cm.role = 'owner' then 0 else 1 end, cm.created_at asc;
$$;
revoke all on function private.list_company_members(uuid) from public, anon;
grant execute on function private.list_company_members(uuid) to authenticated;

create or replace function public.list_company_members(p_company_id uuid)
returns table (
  id uuid, company_id uuid, user_id uuid, role text, status text,
  created_at timestamptz, full_name text, avatar_path text
)
language sql stable security invoker set search_path = ''
as $$ select * from private.list_company_members(p_company_id); $$;
revoke all on function public.list_company_members(uuid) from public, anon;
grant execute on function public.list_company_members(uuid) to authenticated;
