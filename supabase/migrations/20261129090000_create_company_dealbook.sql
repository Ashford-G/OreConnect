-- Company-scoped Dealbook: commercial deals plus invoice, payment and expense entries.
create table if not exists public.dealbook_deals (
 id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
 reference_code text not null, title text not null, counterparty_name text not null,
 counterparty_company_id uuid references public.companies(id) on delete set null,
 source_type text not null default 'external' check(source_type in ('oreconnect','external')),
 source_order_id uuid references public.orders(id) on delete set null, description text,
 deal_date date not null default current_date, expected_close_date date,
 currency text not null default 'USD' check(currency ~ '^[A-Z]{3}$'),
 deal_value numeric(14,2) not null default 0 check(deal_value >= 0),
 status text not null default 'in_progress' check(status in ('open','in_progress','completed','cancelled')),
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 constraint dealbook_reference_per_company unique(company_id,reference_code),
 constraint dealbook_source_order_required check((source_type='external' and source_order_id is null) or (source_type='oreconnect' and source_order_id is not null)),
 constraint dealbook_deal_company_pair unique(id,company_id)
);
create table if not exists public.dealbook_transactions (
 id uuid primary key default gen_random_uuid(), deal_id uuid not null,
 company_id uuid not null references public.companies(id) on delete cascade,
 transaction_type text not null check(transaction_type in ('invoice','payment','expense')),
 amount numeric(14,2) not null check(amount > 0), currency text not null check(currency ~ '^[A-Z]{3}$'),
 transaction_date date not null default current_date, due_date date, reference text, notes text,
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(),
 constraint dealbook_transaction_deal_company_fk foreign key(deal_id,company_id) references public.dealbook_deals(id,company_id) on delete cascade,
 constraint dealbook_due_date_only_for_invoice check(due_date is null or transaction_type='invoice')
);
create index if not exists dealbook_deals_company_date_idx on public.dealbook_deals(company_id,deal_date desc);
create index if not exists dealbook_deals_company_status_idx on public.dealbook_deals(company_id,status);
create index if not exists dealbook_transactions_deal_date_idx on public.dealbook_transactions(deal_id,transaction_date desc);
create index if not exists dealbook_transactions_company_type_idx on public.dealbook_transactions(company_id,transaction_type,transaction_date desc);
alter table public.dealbook_deals enable row level security;
alter table public.dealbook_transactions enable row level security;
drop policy if exists "company members read dealbook deals" on public.dealbook_deals;
create policy "company members read dealbook deals" on public.dealbook_deals for select to authenticated using(private.has_company_role(company_id,array['owner','admin','manager','sales','finance']));
drop policy if exists "sales and managers create dealbook deals" on public.dealbook_deals;
create policy "sales and managers create dealbook deals" on public.dealbook_deals for insert to authenticated with check(created_by=auth.uid() and private.has_company_role(company_id,array['owner','admin','manager','sales']) and (source_type='external' or exists(select 1 from public.orders o where o.id=source_order_id and (o.buyer_company_id=company_id or o.supplier_company_id=company_id))));
drop policy if exists "sales and managers update dealbook deals" on public.dealbook_deals;
create policy "sales and managers update dealbook deals" on public.dealbook_deals for update to authenticated using(private.has_company_role(company_id,array['owner','admin','manager','sales'])) with check(private.has_company_role(company_id,array['owner','admin','manager','sales']) and (source_type='external' or exists(select 1 from public.orders o where o.id=source_order_id and (o.buyer_company_id=company_id or o.supplier_company_id=company_id))));
drop policy if exists "managers delete dealbook deals" on public.dealbook_deals;
create policy "managers delete dealbook deals" on public.dealbook_deals for delete to authenticated using(private.has_company_role(company_id,array['owner','admin','manager']));
drop policy if exists "company members read dealbook transactions" on public.dealbook_transactions;
create policy "company members read dealbook transactions" on public.dealbook_transactions for select to authenticated using(private.has_company_role(company_id,array['owner','admin','manager','sales','finance']));
drop policy if exists "finance sales and managers add dealbook transactions" on public.dealbook_transactions;
create policy "finance sales and managers add dealbook transactions" on public.dealbook_transactions for insert to authenticated with check(created_by=auth.uid() and private.has_company_role(company_id,array['owner','admin','manager','finance','sales']));
drop policy if exists "finance sales and managers update dealbook transactions" on public.dealbook_transactions;
create policy "finance sales and managers update dealbook transactions" on public.dealbook_transactions for update to authenticated using(private.has_company_role(company_id,array['owner','admin','manager','finance','sales'])) with check(private.has_company_role(company_id,array['owner','admin','manager','finance','sales']));
drop policy if exists "finance and managers delete dealbook transactions" on public.dealbook_transactions;
create policy "finance and managers delete dealbook transactions" on public.dealbook_transactions for delete to authenticated using(private.has_company_role(company_id,array['owner','admin','manager','finance']));
drop trigger if exists set_dealbook_deals_updated_at on public.dealbook_deals;
create trigger set_dealbook_deals_updated_at before update on public.dealbook_deals for each row execute function public.set_updated_at();
grant select,insert,update,delete on public.dealbook_deals to authenticated;
grant select,insert,update,delete on public.dealbook_transactions to authenticated;
