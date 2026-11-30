begin;

create table if not exists public.ecocash_payment_attempts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  plan_id uuid not null references public.subscription_plans(id),
  created_by uuid not null references auth.users(id),
  customer_msisdn text not null,
  client_correlator text not null unique,
  amount numeric(12,2) not null check (amount > 0),
  status text not null default 'pending'
    check (status in ('pending','paid','failed')),
  provider_reference text,
  provider_response jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ecocash_payment_attempts_company_created_idx
  on public.ecocash_payment_attempts(company_id, created_at desc);

alter table public.ecocash_payment_attempts enable row level security;
revoke all on public.ecocash_payment_attempts from anon, authenticated;
grant select on public.ecocash_payment_attempts to authenticated;

drop policy if exists "company members read own ecocash attempts"
  on public.ecocash_payment_attempts;

create policy "company members read own ecocash attempts"
on public.ecocash_payment_attempts
for select to authenticated
using (
  private.is_platform_admin()
  or exists (
    select 1
    from public.company_members m
    where m.company_id = ecocash_payment_attempts.company_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  )
);

-- A trial is intended to provide the Professional-tier experience.
-- Explicitly set its listing allowance to unlimited rather than NULL.
update public.subscription_plans
set features = jsonb_set(features, '{active_listings}', '-1'::jsonb, true)
where category = 'trial'
  and (features->>'active_listings' is null or features->>'active_listings' = '');

create or replace function private.finalize_ecocash_subscription_payment(
  p_attempt_id uuid,
  p_provider_reference text,
  p_provider_response jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.ecocash_payment_attempts%rowtype;
  sid uuid;
  interval_name text;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Service role required';
  end if;

  select * into a
  from public.ecocash_payment_attempts
  where id = p_attempt_id
  for update;

  if not found then
    raise exception 'Payment attempt not found';
  end if;

  if a.status = 'paid' then
    select id into sid
    from public.company_subscriptions
    where company_id = a.company_id
      and external_reference = a.client_correlator
    order by created_at desc
    limit 1;
    return sid;
  end if;

  if a.status <> 'pending' then
    raise exception 'Payment attempt is not pending';
  end if;

  select billing_interval into interval_name
  from public.subscription_plans
  where id = a.plan_id
    and is_active
    and category = 'paid'
    and currency = 'USD';

  if not found then
    raise exception 'Plan unavailable';
  end if;

  update public.company_subscriptions
  set status = 'expired', ends_at = now(), updated_at = now()
  where company_id = a.company_id
    and status = 'active'
    and ends_at > now();

  insert into public.company_subscriptions
    (company_id, plan_id, status, starts_at, ends_at,
     external_reference, is_trial, updated_at)
  values
    (a.company_id, a.plan_id, 'active', now(),
     case
       when interval_name = 'annually' then now() + interval '1 year'
       else now() + interval '1 month'
     end,
     a.client_correlator, false, now())
  returning id into sid;

  insert into public.subscription_payments
    (company_id, subscription_id, submitted_by, amount, currency,
     payment_method, payment_reference, status, admin_note, reviewed_at)
  values
    (a.company_id, sid, a.created_by, a.amount, 'USD',
     'ecocash',
     coalesce(nullif(p_provider_reference, ''), a.client_correlator),
     'approved',
     'Automatically confirmed by EcoCash Online Payments API',
     now());

  update public.ecocash_payment_attempts
  set status = 'paid',
      provider_reference = nullif(p_provider_reference, ''),
      provider_response = coalesce(p_provider_response, '{}'::jsonb),
      updated_at = now()
  where id = p_attempt_id;

  return sid;
end;
$$;

revoke all on function private.finalize_ecocash_subscription_payment(uuid,text,jsonb)
  from public, anon, authenticated;
grant execute on function private.finalize_ecocash_subscription_payment(uuid,text,jsonb)
  to service_role;

create or replace function public.finalize_ecocash_subscription_payment(
  p_attempt_id uuid,
  p_provider_reference text,
  p_provider_response jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  return private.finalize_ecocash_subscription_payment(
    p_attempt_id, p_provider_reference, p_provider_response
  );
end;
$$;

revoke all on function public.finalize_ecocash_subscription_payment(uuid,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.finalize_ecocash_subscription_payment(uuid,text,jsonb)
  to service_role;

create or replace function private.company_plan_feature(
  p_company_id uuid,
  p_feature text
) returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p.features->>p_feature, '')
  from public.company_subscriptions cs
  join public.subscription_plans p on p.id = cs.plan_id
  where cs.company_id = p_company_id
    and cs.status = 'active'
    and cs.starts_at <= now()
    and cs.ends_at > now()
  order by cs.ends_at desc
  limit 1;
$$;

create or replace function private.enforce_listing_subscription_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  lim integer;
  used integer;
begin
  -- Drafts are allowed; the entitlement is checked when a listing is
  -- submitted for review, published, or kept paused.
  if new.status not in ('pending_review', 'published', 'paused') then
    return new;
  end if;

  if tg_op = 'UPDATE'
     and old.company_id = new.company_id
     and old.status = new.status then
    return new;
  end if;

  lim := nullif(
    private.company_plan_feature(new.company_id, 'active_listings'), ''
  )::integer;

  if lim is null then
    raise exception 'An active subscription with a listing allowance is required to submit listings';
  end if;

  if lim < 0 then
    return new;
  end if;

  select count(*) into used
  from public.listings l
  where l.company_id = new.company_id
    and l.status in ('pending_review', 'published', 'paused')
    and (tg_op = 'INSERT' or l.id <> new.id);

  if used >= lim then
    raise exception 'Your plan allows up to % active listings. Upgrade to add more.', lim;
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_listing_subscription_limit on public.listings;
create trigger enforce_listing_subscription_limit
before insert or update of company_id, status
on public.listings
for each row
execute function private.enforce_listing_subscription_limit();

create or replace function private.enforce_company_team_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  lim integer;
  used integer;
begin
  if tg_op = 'UPDATE'
     and old.company_id = new.company_id
     and old.status = new.status then
    return new;
  end if;

  if new.status not in ('active', 'invited', 'pending') then
    return new;
  end if;

  if new.role = 'owner'
     and not exists (
       select 1 from public.company_members m
       where m.company_id = new.company_id
     ) then
    return new;
  end if;

  lim := nullif(
    private.company_plan_feature(new.company_id, 'team_accounts'), ''
  )::integer;

  if lim is null then
    raise exception 'An active subscription with a team allowance is required to add team members';
  end if;

  select count(*) into used
  from public.company_members m
  where m.company_id = new.company_id
    and m.status in ('active', 'invited')
    and (tg_op = 'INSERT' or m.id <> new.id);

  if used >= lim then
    raise exception 'Your plan allows up to % team accounts. Upgrade to add more.', lim;
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_company_team_limit on public.company_members;
create trigger enforce_company_team_limit
before insert or update of company_id, status
on public.company_members
for each row
execute function private.enforce_company_team_limit();

revoke all on function private.company_plan_feature(uuid,text)
  from public, anon, authenticated;
revoke all on function private.enforce_listing_subscription_limit()
  from public, anon, authenticated;
revoke all on function private.enforce_company_team_limit()
  from public, anon, authenticated;

commit;
