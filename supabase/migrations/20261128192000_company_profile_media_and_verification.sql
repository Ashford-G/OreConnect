-- Company profile photography and secure verification review workflow.
-- Existing production deployment already has these objects; this migration
-- records the backend setup for future environments.

create table if not exists public.company_media (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  storage_path text not null unique,
  caption text,
  alt_text text,
  display_order integer not null default 0,
  uploaded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint company_media_storage_path_check check (length(trim(storage_path)) > 0),
  constraint company_media_company_path_check check (storage_path like company_id::text || '/%')
);
create index if not exists company_media_company_order_idx
  on public.company_media(company_id, display_order, created_at);
alter table public.company_media enable row level security;

drop policy if exists "public reads active company gallery" on public.company_media;
create policy "public reads active company gallery" on public.company_media
for select to anon, authenticated
using (
  exists (select 1 from public.companies c where c.id = company_media.company_id and c.is_active = true)
  or private.is_company_member(company_media.company_id)
  or private.is_platform_admin()
);

drop policy if exists "company managers add gallery media" on public.company_media;
create policy "company managers add gallery media" on public.company_media
for insert to authenticated
with check (
  uploaded_by = auth.uid()
  and private.can_manage_company(company_id)
  and exists (select 1 from public.companies c where c.id = company_media.company_id and c.is_active = true)
  and storage_path like company_id::text || '/%'
);

drop policy if exists "company managers update gallery media" on public.company_media;
create policy "company managers update gallery media" on public.company_media
for update to authenticated
using (
  private.can_manage_company(company_id)
  and exists (select 1 from public.companies c where c.id = company_media.company_id and c.is_active = true)
)
with check (
  private.can_manage_company(company_id)
  and exists (select 1 from public.companies c where c.id = company_media.company_id and c.is_active = true)
  and storage_path like company_id::text || '/%'
);

drop policy if exists "company managers delete gallery media" on public.company_media;
create policy "company managers delete gallery media" on public.company_media
for delete to authenticated
using (
  private.can_manage_company(company_id)
  and exists (select 1 from public.companies c where c.id = company_media.company_id and c.is_active = true)
);

drop trigger if exists set_company_media_updated_at on public.company_media;
create trigger set_company_media_updated_at
before update on public.company_media
for each row execute function public.set_updated_at();

create or replace function private.can_manage_company_media_path(p_object_name text)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $function$
declare
  v_folder text;
  v_company_id uuid;
begin
  v_folder := (storage.foldername(p_object_name))[1];
  if v_folder is null or v_folder !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  v_company_id := v_folder::uuid;
  return private.can_manage_company(v_company_id)
    and exists (select 1 from public.companies c where c.id = v_company_id and c.is_active = true);
exception when others then
  return false;
end;
$function$;
revoke all on function private.can_manage_company_media_path(text) from public, anon;
grant execute on function private.can_manage_company_media_path(text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('company-media', 'company-media', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "public company media read" on storage.objects;
create policy "public company media read" on storage.objects
for select to anon, authenticated using (bucket_id = 'company-media');
drop policy if exists "company managers upload media" on storage.objects;
create policy "company managers upload media" on storage.objects
for insert to authenticated with check (bucket_id = 'company-media' and private.can_manage_company_media_path(name));
drop policy if exists "company managers update media" on storage.objects;
create policy "company managers update media" on storage.objects
for update to authenticated using (bucket_id = 'company-media' and private.can_manage_company_media_path(name))
with check (bucket_id = 'company-media' and private.can_manage_company_media_path(name));
drop policy if exists "company managers delete media" on storage.objects;
create policy "company managers delete media" on storage.objects
for delete to authenticated using (bucket_id = 'company-media' and private.can_manage_company_media_path(name));

-- Admin-only review: no direct UPDATE policy is left on verification_documents.
drop policy if exists "platform admins update verification documents" on public.verification_documents;
drop policy if exists "platform admins review verification documents" on public.verification_documents;
create index if not exists verification_documents_company_status_created_idx
  on public.verification_documents(company_id, status, created_at desc);
create index if not exists verification_documents_expiry_idx
  on public.verification_documents(expires_at) where expires_at is not null;

create or replace function private.review_company_verification_document(
  p_document_id uuid,
  p_status text,
  p_reviewer_note text default null,
  p_expires_at date default null,
  p_company_status text default null
)
returns public.verification_documents
language plpgsql security definer
set search_path = ''
as $function$
declare
  v_doc public.verification_documents;
  v_company_id uuid;
begin
  if auth.uid() is null or not private.is_platform_admin() then
    raise exception 'Only platform administrators can review verification documents';
  end if;
  if p_status not in ('approved','rejected') then
    raise exception 'Review status must be approved or rejected';
  end if;
  if p_company_status is not null and p_company_status not in ('pending','verified','rejected','suspended','unverified') then
    raise exception 'Invalid company verification status';
  end if;
  select * into v_doc from public.verification_documents where id = p_document_id for update;
  if not found then raise exception 'Verification document not found'; end if;
  if v_doc.status = 'expired' then raise exception 'Expired documents cannot be reviewed; request a fresh upload'; end if;
  update public.verification_documents
  set status = p_status, reviewer_id = auth.uid(),
      reviewer_note = nullif(left(coalesce(p_reviewer_note,''),2000),''),
      expires_at = p_expires_at, reviewed_at = now()
  where id = p_document_id returning * into v_doc;
  v_company_id := v_doc.company_id;
  if p_company_status is not null then
    update public.companies set verification_status = p_company_status, updated_at = now() where id = v_company_id;
  elsif p_status = 'rejected' then
    update public.companies set verification_status = 'rejected', updated_at = now() where id = v_company_id;
  end if;
  return v_doc;
end;
$function$;
revoke all on function private.review_company_verification_document(uuid,text,text,date,text) from public, anon, authenticated;

create or replace function public.review_company_verification_document(
  p_document_id uuid,
  p_status text,
  p_reviewer_note text default null,
  p_expires_at date default null,
  p_company_status text default null
)
returns public.verification_documents
language sql security definer
set search_path = ''
as $function$
  select private.review_company_verification_document(p_document_id,p_status,p_reviewer_note,p_expires_at,p_company_status);
$function$;
revoke all on function public.review_company_verification_document(uuid,text,text,date,text) from public, anon;
grant execute on function public.review_company_verification_document(uuid,text,text,date,text) to authenticated;
