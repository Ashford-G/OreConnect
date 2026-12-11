-- OreConnect launch subscription model and free standard company verification.
-- Safe to re-run. Keeps legacy plans, subscriptions, payment attempts and audit rows.
-- Apply to the existing OreConnect Supabase project only after reviewing this file.

begin;

do $$
declare
  free_plan_id uuid;
  pro_plan_id uuid;
  free_features jsonb := jsonb_build_object(
    'tier', 'free',
    'active_listings', 5,
    'team_accounts', 2,
    'rfqs', true,
    'rfq_management', true,
    'quotation_management', true,
    'basic_dashboard', true,
    'basic_messaging', true,
    'company_profile', true,
    'receive_enquiries', true,
    'verification_application', true,
    'marketplace_browsing', true,
    'dealbook', false,
    'media_gallery', false,
    'team_roles', false,
    'procurement_tracking', false,
    'advanced_dashboard', false,
    'advanced_reporting', false,
    'multiple_sites', false,
    'extended_audit_logs', false,
    'priority_support', false,
    'custom_onboarding', false
  );
  pro_features jsonb := jsonb_build_object(
    'tier', 'pro',
    'active_listings', -1,
    'team_accounts', 30,
    'rfqs', true,
    'rfq_management', true,
    'quotation_management', true,
    'basic_dashboard', true,
    'basic_messaging', true,
    'company_profile', true,
    'receive_enquiries', true,
    'verification_application', true,
    'marketplace_browsing', true,
    'dealbook', true,
    'media_gallery', true,
    'team_roles', true,
    'procurement_tracking', true,
    'advanced_dashboard', true,
    'advanced_reporting', true,
    'multiple_sites', true,
    'extended_audit_logs', true,
    'priority_support', true,
    'custom_onboarding', true
  );
begin
  select id into free_plan_id
  from public.subscription_plans
  where name = 'Free' and category = 'free'
  order by created_at desc
  limit 1;

  if free_plan_id is null then
    insert into public.subscription_plans
      (name, description, category, price, currency, billing_interval, features, is_active)
    values
      ('Free', 'Permanent basic access to the OreConnect company directory and mining marketplace.',
       'free', 0, 'USD', 'monthly', free_features, true)
    returning id into free_plan_id;
  else
    update public.subscription_plans
       set description = 'Permanent basic access to the OreConnect company directory and mining marketplace.',
           price = 0, currency = 'USD', billing_interval = 'monthly',
           features = free_features, is_active = true
     where id = free_plan_id;
  end if;

  select id into pro_plan_id
  from public.subscription_plans
  where name = 'Pro' and category = 'paid'
  order by created_at desc
  limit 1;

  if pro_plan_id is null then
    insert into public.subscription_plans
      (name, description, category, price, currency, billing_interval, features, is_active)
    values
      ('Pro', 'One combined OreConnect membership with the complete professional feature set.',
       'paid', 49.99, 'USD', 'monthly', pro_features, true)
    returning id into pro_plan_id;
  else
    update public.subscription_plans
       set description = 'One combined OreConnect membership with the complete professional feature set.',
           price = 49.99, currency = 'USD', billing_interval = 'monthly',
           features = pro_features, is_active = true
     where id = pro_plan_id;
  end if;

  -- Keep the old plan rows for historical references, but stop offering them.
  update public.subscription_plans
     set is_active = false
   where id not in (free_plan_id, pro_plan_id);
end;
$$;

-- A company without a current Pro subscription receives permanent Free entitlements.
create or replace function private.company_plan_feature(
  p_company_id uuid,
  p_feature text
) returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select p.features->>p_feature
      from public.company_subscriptions cs
      join public.subscription_plans p on p.id = cs.plan_id
      where cs.company_id = p_company_id
        and cs.status = 'active'
        and cs.starts_at <= now()
        and cs.ends_at > now()
        and p.name = 'Pro'
        and p.category = 'paid'
        and p.is_active = true
      order by cs.ends_at desc, cs.created_at desc
      limit 1
    ),
    (
      select p.features->>p_feature
      from public.subscription_plans p
      where p.name = 'Free'
        and p.category = 'free'
        and p.is_active = true
      order by p.created_at desc
      limit 1
    ),
    ''
  );
$$;

create or replace function private.company_subscription_access(
  p_company_id uuid
) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_platform_admin()
    or exists (
      select 1
      from public.company_subscriptions cs
      join public.subscription_plans p on p.id = cs.plan_id
      where cs.company_id = p_company_id
        and cs.status = 'active'
        and cs.starts_at <= now()
        and cs.ends_at > now()
        and p.name = 'Pro'
        and p.category = 'paid'
        and p.is_active = true
    )
    or exists (
      select 1 from public.subscription_plans p
      where p.name = 'Free'
        and p.category = 'free'
        and p.is_active = true
    );
$$;

-- Return Pro when currently subscribed; otherwise return the permanent Free plan.
create or replace function public.get_company_entitlements(p_company_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_subscription record;
  v_free record;
  v_admin boolean := false;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  v_admin := private.is_platform_admin();
  if not v_admin and not private.is_company_member(p_company_id) then
    raise exception 'Company membership required';
  end if;

  select
    cs.id as subscription_id,
    cs.status,
    cs.starts_at,
    cs.ends_at,
    cs.is_trial,
    p.id as plan_id,
    p.name as plan_name,
    p.features
  into v_subscription
  from public.company_subscriptions cs
  join public.subscription_plans p on p.id = cs.plan_id
  where cs.company_id = p_company_id
    and cs.status = 'active'
    and cs.starts_at <= now()
    and cs.ends_at > now()
    and p.name = 'Pro'
    and p.category = 'paid'
    and p.is_active = true
  order by cs.ends_at desc, cs.created_at desc
  limit 1;

  if found then
    return jsonb_build_object(
      'company_id', p_company_id,
      'active', true,
      'is_admin', v_admin,
      'status', v_subscription.status,
      'plan_name', v_subscription.plan_name,
      'plan_id', v_subscription.plan_id,
      'starts_at', v_subscription.starts_at,
      'ends_at', v_subscription.ends_at,
      'is_trial', false,
      'features', coalesce(v_subscription.features, '{}'::jsonb)
    );
  end if;

  select p.id as plan_id, p.name as plan_name, p.features
    into v_free
  from public.subscription_plans p
  where p.name = 'Free'
    and p.category = 'free'
    and p.is_active = true
  order by p.created_at desc
  limit 1;

  if not found then
    raise exception 'The permanent Free plan has not been configured';
  end if;

  return jsonb_build_object(
    'company_id', p_company_id,
    'active', true,
    'is_admin', v_admin,
    'status', 'active',
    'plan_name', v_free.plan_name,
    'plan_id', v_free.plan_id,
    'starts_at', null,
    'ends_at', null,
    'is_trial', false,
    'features', coalesce(v_free.features, '{}'::jsonb)
  );
end;
$$;

-- Standard company verification is free; document review remains administrator-controlled.
create or replace function private.submit_company_verification(p_company_id uuid)
returns public.companies
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company public.companies;
begin
  if auth.uid() is null or not private.can_manage_company(p_company_id) then
    raise exception 'Only an active company manager can submit verification';
  end if;

  if not exists (
    select 1
    from public.verification_documents vd
    where vd.company_id = p_company_id
      and vd.status = 'pending'
  ) then
    raise exception 'Upload at least one verification document before submitting';
  end if;

  update public.companies
     set verification_status = 'pending', updated_at = now()
   where id = p_company_id
   returning * into v_company;

  return v_company;
end;
$$;

commit;
