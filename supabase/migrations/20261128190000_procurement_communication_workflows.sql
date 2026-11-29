-- Buyer/supplier conversation creation and buyer-side quotation decisions.
-- No new tables are introduced. Existing RLS-protected tables remain in use.

create or replace function private.start_conversation(
  p_rfq_id uuid,
  p_my_company_id uuid,
  p_other_company_id uuid
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_buyer_company_id uuid;
  v_conversation_id uuid;
begin
  if v_user is null then
    raise exception 'Authentication required';
  end if;
  if p_my_company_id is null or p_other_company_id is null
     or p_my_company_id = p_other_company_id then
    raise exception 'Select two different companies';
  end if;
  if not private.is_company_member(p_my_company_id) then
    raise exception 'You are not a member of the selected company';
  end if;

  select r.buyer_company_id into v_buyer_company_id
  from public.rfqs r where r.id = p_rfq_id;
  if v_buyer_company_id is null then
    raise exception 'Request for quotation not found';
  end if;

  if p_my_company_id = v_buyer_company_id then
    if not exists (
      select 1 from public.quotes q
      where q.rfq_id = p_rfq_id and q.supplier_company_id = p_other_company_id
    ) then
      raise exception 'The selected supplier has not quoted on this request';
    end if;
  elsif p_other_company_id = v_buyer_company_id then
    if not exists (
      select 1 from public.quotes q
      where q.rfq_id = p_rfq_id and q.supplier_company_id = p_my_company_id
    ) then
      raise exception 'Your company has not quoted on this request';
    end if;
  else
    raise exception 'Conversation companies must be the RFQ buyer and a participating supplier';
  end if;

  select c.id into v_conversation_id
  from public.conversations c
  where c.rfq_id = p_rfq_id
    and ((c.company_one_id = p_my_company_id and c.company_two_id = p_other_company_id)
      or (c.company_one_id = p_other_company_id and c.company_two_id = p_my_company_id))
  limit 1;

  if v_conversation_id is not null then return v_conversation_id; end if;

  insert into public.conversations (rfq_id, company_one_id, company_two_id, created_by)
  values (p_rfq_id, p_my_company_id, p_other_company_id, v_user)
  returning id into v_conversation_id;
  return v_conversation_id;
end;
$$;

create or replace function public.start_conversation(
  p_rfq_id uuid, p_my_company_id uuid, p_other_company_id uuid
) returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.start_conversation(p_rfq_id, p_my_company_id, p_other_company_id);
$$;

revoke all on function private.start_conversation(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function private.start_conversation(uuid, uuid, uuid) to authenticated;
revoke all on function public.start_conversation(uuid, uuid, uuid) from public, anon;
grant execute on function public.start_conversation(uuid, uuid, uuid) to authenticated;

create or replace function private.respond_to_quote(p_quote_id uuid, p_decision text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_buyer_company_id uuid;
  v_rfq_status text;
  v_quote_status text;
  v_validity_until date;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_decision not in ('shortlisted', 'rejected') then
    raise exception 'Decision must be shortlisted or rejected';
  end if;

  select r.buyer_company_id, r.status, q.status, q.validity_until
  into v_buyer_company_id, v_rfq_status, v_quote_status, v_validity_until
  from public.quotes q join public.rfqs r on r.id = q.rfq_id
  where q.id = p_quote_id for update of q, r;

  if v_buyer_company_id is null then raise exception 'Quotation not found'; end if;
  if not private.can_manage_company(v_buyer_company_id) then
    raise exception 'Only an authorised buyer company manager can respond to quotations';
  end if;
  if v_rfq_status not in ('open', 'under_review') then
    raise exception 'This request is no longer accepting quotation decisions';
  end if;
  if v_quote_status not in ('submitted', 'shortlisted') then
    raise exception 'This quotation can no longer be changed';
  end if;

  if v_validity_until is not null and v_validity_until < current_date then
    update public.quotes set status = 'expired', updated_at = now()
    where id = p_quote_id and status in ('submitted', 'shortlisted');
    return;
  end if;

  update public.quotes set status = p_decision, updated_at = now()
  where id = p_quote_id;
end;
$$;

create or replace function public.respond_to_quote(p_quote_id uuid, p_decision text)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.respond_to_quote(p_quote_id, p_decision);
$$;

revoke all on function private.respond_to_quote(uuid, text) from public, anon, authenticated;
grant execute on function private.respond_to_quote(uuid, text) to authenticated;
revoke all on function public.respond_to_quote(uuid, text) from public, anon;
grant execute on function public.respond_to_quote(uuid, text) to authenticated;


create or replace function private.accept_quote(p_quote_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_quote public.quotes%rowtype;
  v_rfq public.rfqs%rowtype;
  v_order_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into v_quote from public.quotes where id=p_quote_id for update;
  if not found then raise exception 'Quote not found'; end if;
  select * into v_rfq from public.rfqs where id=v_quote.rfq_id for update;
  if not found or not private.can_manage_company(v_rfq.buyer_company_id) then
    raise exception 'Only an authorised buyer-company manager can accept this quote';
  end if;
  if v_quote.status not in ('submitted','shortlisted') or v_rfq.status not in ('open','under_review') then
    raise exception 'This quote is no longer available';
  end if;
  if v_quote.validity_until is not null and v_quote.validity_until < current_date then
    raise exception 'This quotation has expired';
  end if;
  update public.quotes set status='accepted',updated_at=now() where id=p_quote_id;
  update public.rfqs set status='awarded',updated_at=now() where id=v_rfq.id;
  insert into public.orders(rfq_id,quote_id,buyer_company_id,supplier_company_id,created_by,amount,currency)
  values(v_rfq.id,v_quote.id,v_rfq.buyer_company_id,v_quote.supplier_company_id,auth.uid(),v_quote.amount,v_quote.currency)
  returning id into v_order_id;
  insert into public.order_events(order_id,actor_id,event_type,note)
  values(v_order_id,auth.uid(),'created','Order created from accepted quotation');
  return v_order_id;
end;
$function$;
