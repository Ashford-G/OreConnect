drop policy if exists "finance and sales add dealbook attachments" on public.dealbook_attachments;
create policy "finance and sales add dealbook attachments" on public.dealbook_attachments for insert to authenticated
with check(uploaded_by=auth.uid() and storage_path like company_id::text || '/' || deal_id::text || '/' || auth.uid()::text || '/%' and private.has_company_role(company_id,array['owner','admin','manager','sales','finance']));
alter table public.dealbook_attachments drop constraint if exists dealbook_attachment_path_matches_company;
alter table public.dealbook_attachments add constraint dealbook_attachment_path_matches_company check(storage_path like company_id::text || '/' || deal_id::text || '/%');
