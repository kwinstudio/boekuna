-- Peppol e-facturen (Kwin 2026-12-14, "Fix peppol").
-- Boekuna sends invoices over Peppol through one Recommand team (access point). Every Boekuna
-- account that wants to send gets its own company in that team, registered with its KVK number
-- (Peppol address 0106:<kvk>), and confirms its identity once through Recommand's link.
-- Only the edge function "peppol" (service role) writes these tables; users can read their own rows.

create table if not exists public.peppol_companies (
  user_id uuid primary key references auth.users(id) on delete cascade,
  provider text not null default 'recommand',
  provider_company_id text not null,
  peppol_id text not null,
  is_verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint peppol_companies_provider check (provider in ('recommand')),
  constraint peppol_companies_peppol_id_format check (peppol_id ~ '^[0-9]{4}:[A-Za-z0-9]{1,50}$')
);

alter table public.peppol_companies enable row level security;
drop policy if exists peppol_companies_select_own on public.peppol_companies;
create policy peppol_companies_select_own on public.peppol_companies
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.peppol_companies from anon, authenticated;
grant select on public.peppol_companies to authenticated;

-- One row per sent e-factuur: history, and a monthly limit per account (access point volume is shared).
create table if not exists public.peppol_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  invoice_ref text not null,
  invoice_number text not null default '',
  kind text not null default 'invoice',
  recipient text not null,
  provider_document_id text,
  delivery_status text,
  sent_at timestamptz not null default now(),
  constraint peppol_documents_kind check (kind in ('invoice','creditnote'))
);
create index if not exists peppol_documents_user_sent_idx
  on public.peppol_documents(user_id, sent_at desc);

alter table public.peppol_documents enable row level security;
drop policy if exists peppol_documents_select_own on public.peppol_documents;
create policy peppol_documents_select_own on public.peppol_documents
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.peppol_documents from anon, authenticated;
grant select on public.peppol_documents to authenticated;
