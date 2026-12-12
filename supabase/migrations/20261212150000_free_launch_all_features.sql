-- OreConnect temporary free-launch mode.
-- All company features and quota limits remain free until the Visa/Mastercard
-- gateway is implemented and the platform owner explicitly activates Pro.
-- Company membership/RLS checks are retained; subscription/payment history is untouched.

begin;

create or replace function private.company_plan_feature(p_company_id uuid, p_feature text)
returns text language sql stable security definer set search_path to ''
as $function$
  select case
    when not private.is_company_member(p_company_id) and not private.is_platform_admin() then null
    when p_feature in ('active_listings','team_accounts') then '-1'
    else 'true'
  end;
$function$;

create or replace function private.company_subscription_access(p_company_id uuid)
returns boolean language sql stable security definer set search_path to ''
as $function$
  select private.is_platform_admin() or private.is_company_member(p_company_id);
$function$;

create or replace function private.require_company_feature(p_company_id uuid, p_feature text)
returns void language plpgsql security definer set search_path to ''
as $function$
begin
  if private.is_platform_admin() or private.is_company_member(p_company_id) then return; end if;
  raise exception 'Company membership required to use this feature';
end;
$function$;

create or replace function private.enforce_company_team_limit()
returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  -- Subscription-based team quotas are paused during free launch.
  return new;
end;
$function$;

create or replace function public.get_company_entitlements(p_company_id uuid)
returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_admin boolean := false;
  v_features jsonb := jsonb_build_object(
    'tier','free_launch','active_listings',-1,'team_accounts',-1,
    'rfqs',true,'rfq_management',true,'dealbook',true,'team_roles',true,
    'media_gallery',true,'multiple_sites',true,'basic_messaging',true,
    'company_profile',true,'priority_support',true,'custom_onboarding',true,
    'receive_enquiries',true,'advanced_dashboard',true,'advanced_reporting',true,
    'extended_audit_logs',true,'procurement_tracking',true,
    'quotation_management',true,'verification_application',true,
    'marketplace_browsing',true,'basic_dashboard',true
  );
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  v_admin := private.is_platform_admin();
  if not v_admin and not private.is_company_member(p_company_id) then
    raise exception 'Company membership required';
  end if;
  return jsonb_build_object(
    'company_id',p_company_id,'active',true,'is_admin',v_admin,
    'status','free_launch','plan_name','Free Launch Access','plan_id',null,
    'starts_at',null,'ends_at',null,'is_trial',false,'features',v_features
  );
end;
$function$;

create or replace function public.has_company_feature(p_company_id uuid, p_feature text)
returns boolean language plpgsql stable security definer set search_path to ''
as $function$
begin
  if auth.uid() is null then return false; end if;
  if private.is_platform_admin() then return true; end if;
  if not private.is_company_member(p_company_id) then return false; end if;
  return true;
end;
$function$;

create or replace function public.has_company_subscription_access(p_company_id uuid)
returns boolean language plpgsql stable security definer set search_path to ''
as $function$
begin
  if auth.uid() is null then return false; end if;
  if private.is_platform_admin() then return true; end if;
  return private.is_company_member(p_company_id);
end;
$function$;

commit;
