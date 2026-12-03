-- OreConnect procurement notifications and single-award safeguards.
-- Already applied to the connected production Supabase project on 3 Dec 2026.
-- Add to GitHub for migration history only; do not replay against that same DB.

create or replace function private.notify_procurement_participants()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare
  v_buyer_company_id uuid;
  v_company_id uuid;
  v_title text;
begin
  if tg_table_name = 'rfqs' and tg_op = 'INSERT' then
    if new.visibility = 'public' and new.status in ('open','under_review') then
      for v_company_id in
        select c.id from public.companies c
        where c.is_active = true and c.id <> new.buyer_company_id
          and (
            (new.category = 'equipment' and c.business_type in ('equipment_supplier','mining_contractor','other'))
            or (new.category = 'supplies' and c.business_type in ('consumables_supplier','equipment_supplier','other'))
            or (new.category = 'logistics' and c.business_type in ('logistics_provider','other'))
            or (new.category = 'services' and c.business_type in ('assay_lab','professional_services','mining_contractor','other'))
            or (new.category = 'rentals' and c.business_type in ('rental_provider','equipment_supplier','other'))
          )
      loop
        insert into public.notifications(user_id,type,title,body,link_path)
        select distinct cm.user_id, 'rfq_opened',
          'New procurement request: ' || new.title,
          'A buyer has published a request that may match your company services.',
          '/?tab=rfqs'
        from public.company_members cm
        where cm.company_id = v_company_id and cm.status = 'active';
      end loop;
    end if;
    return new;
  elsif tg_table_name = 'quotes' and tg_op = 'INSERT' then
    select r.buyer_company_id, r.title into v_buyer_company_id, v_title
    from public.rfqs r where r.id = new.rfq_id;
    insert into public.notifications(user_id,type,title,body,link_path)
    select distinct cm.user_id, 'quote_received', 'New quotation received',
      'A supplier has submitted a quotation for "' || coalesce(v_title,'your RFQ') || '".',
      '/?tab=workspace'
    from public.company_members cm
    where cm.company_id = v_buyer_company_id and cm.status = 'active'
      and cm.user_id is distinct from auth.uid();
    return new;
  elsif tg_table_name = 'quotes' and tg_op = 'UPDATE' then
    if new.status is distinct from old.status
       and new.status in ('shortlisted','rejected','accepted') then
      insert into public.notifications(user_id,type,title,body,link_path)
      select distinct cm.user_id, 'quote_' || new.status,
        case new.status
          when 'shortlisted' then 'Your quotation was shortlisted'
          when 'rejected' then 'Your quotation was not selected'
          else 'Your quotation was accepted'
        end,
        'The buyer has updated the status of your quotation.',
        '/?tab=workspace'
      from public.company_members cm
      where cm.company_id = new.supplier_company_id and cm.status = 'active'
        and cm.user_id is distinct from auth.uid();
    end if;
    return new;
  elsif tg_table_name = 'orders' and tg_op = 'INSERT' then
    insert into public.notifications(user_id,type,title,body,link_path)
    select distinct cm.user_id, 'order_created', 'New order created',
      'A buyer accepted your quotation. Review the order in your workspace.',
      '/?tab=workspace'
    from public.company_members cm
    where cm.company_id = new.supplier_company_id and cm.status = 'active'
      and cm.user_id is distinct from auth.uid();
    return new;
  elsif tg_table_name = 'orders' and tg_op = 'UPDATE' then
    if new.status is distinct from old.status then
      insert into public.notifications(user_id,type,title,body,link_path)
      select distinct cm.user_id, 'order_status', 'Order status updated',
        'Order #' || left(new.id::text,8) || ' is now ' || replace(new.status,'_',' ') || '.',
        '/?tab=workspace'
      from public.company_members cm
      where cm.company_id in (new.buyer_company_id,new.supplier_company_id)
        and cm.status = 'active' and cm.user_id is distinct from auth.uid();
    end if;
    return new;
  end if;
  return coalesce(new,old);
end;
$function$;

revoke all on function private.notify_procurement_participants() from public, anon, authenticated;

drop trigger if exists notify_new_procurement_rfq on public.rfqs;
create trigger notify_new_procurement_rfq after insert on public.rfqs
for each row execute function private.notify_procurement_participants();

drop trigger if exists notify_procurement_quotes on public.quotes;
create trigger notify_procurement_quotes after insert or update of status on public.quotes
for each row execute function private.notify_procurement_participants();

drop trigger if exists notify_procurement_orders on public.orders;
create trigger notify_procurement_orders after insert or update of status on public.orders
for each row execute function private.notify_procurement_participants();

create or replace function private.accept_quote(p_quote_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $function$
declare
  v_quote public.quotes%rowtype;
  v_rfq public.rfqs%rowtype;
  v_order_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into v_quote from public.quotes where id = p_quote_id for update;
  if not found then raise exception 'Quote not found'; end if;
  select * into v_rfq from public.rfqs where id = v_quote.rfq_id for update;
  if not found or not private.can_manage_company(v_rfq.buyer_company_id) then
    raise exception 'Only an authorised buyer-company manager can accept this quote';
  end if;
  if v_quote.status not in ('submitted','shortlisted')
     or v_rfq.status not in ('open','under_review') then
    raise exception 'This quote is no longer available';
  end if;
  if v_quote.validity_until is not null and v_quote.validity_until < current_date then
    raise exception 'This quotation has expired';
  end if;
  update public.quotes set status = 'accepted', updated_at = now() where id = p_quote_id;
  update public.quotes set status = 'rejected', updated_at = now()
  where rfq_id = v_rfq.id and id <> p_quote_id and status in ('submitted','shortlisted');
  update public.rfqs set status = 'awarded', updated_at = now() where id = v_rfq.id;
  insert into public.orders(rfq_id,quote_id,buyer_company_id,supplier_company_id,created_by,amount,currency)
  values(v_rfq.id,v_quote.id,v_rfq.buyer_company_id,v_quote.supplier_company_id,auth.uid(),v_quote.amount,v_quote.currency)
  returning id into v_order_id;
  insert into public.order_events(order_id,actor_id,event_type,note)
  values(v_order_id,auth.uid(),'created','Order created from accepted quotation');
  return v_order_id;
end;
$function$;

revoke all on function private.accept_quote(uuid) from public, anon, authenticated;
grant execute on function private.accept_quote(uuid) to authenticated;
