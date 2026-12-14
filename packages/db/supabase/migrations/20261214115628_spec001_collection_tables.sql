-- Spec 001 R1: configuration and collection tables, as described in docs/architecture/data-model.md.
-- RLS is on for every table with no policy yet (dashboard policies come in spec 007), so only the
-- worker, which uses the secret key (service_role), can read or write.

-- Keeps updated_at honest without every writer having to remember it.
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Configuration -------------------------------------------------------------------------------

create table public.niches (
  id uuid primary key default gen_random_uuid(),
  -- BR-603: lowercase kebab-case and never changed once created.
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  enabled boolean not null default true,
  youtube_category_ids text[] not null default '{}',
  -- Null means the niche uses the default from app_settings (BR-205).
  threshold_instant smallint check (threshold_instant between 0 and 100),
  threshold_digest smallint check (threshold_digest between 0 and 100),
  relevance_min numeric(3, 2) check (relevance_min between 0 and 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.niche_keywords (
  id uuid primary key default gen_random_uuid(),
  niche_id uuid not null references public.niches (id) on delete cascade,
  term text not null,
  kind text not null check (kind in ('include', 'exclude')),
  priority text not null default 'normal' check (priority in ('high', 'normal')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (niche_id, term, kind),
  -- BR-103: only include keywords can be high priority, since only they are searched.
  check (kind = 'include' or priority = 'normal')
);

create table public.niche_rss_feeds (
  id uuid primary key default gen_random_uuid(),
  niche_id uuid not null references public.niches (id) on delete cascade,
  name text not null,
  url text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (niche_id, url)
);

create table public.app_settings (
  key text primary key,
  value jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Collection ----------------------------------------------------------------------------------

create table public.scans (
  id uuid primary key default gen_random_uuid(),
  job text not null check (job in ('scan-trending', 'scan-niche')),
  status text not null check (status in ('running', 'succeeded', 'partial', 'failed')),
  started_at timestamptz not null,
  finished_at timestamptz,
  stats jsonb not null default '{}',
  -- Never holds a secret (BR-503).
  error_summary text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  source_type text not null check (source_type in ('youtube', 'threads', 'rss')),
  source_id text not null,
  url text not null,
  title text not null,
  -- Same 500-character cap as the Item schema in packages/core.
  description text check (char_length(description) <= 500),
  -- Public names and ids only (BR-501).
  author_name text,
  author_id text,
  published_at timestamptz not null,
  youtube_category_id text,
  duration_seconds integer check (duration_seconds >= 0),
  thumbnail_url text,
  -- BR-206: false when the source gives no view count.
  metrics_available boolean not null,
  -- Null only between the upsert and the follow-up update in persistBatch (plan §3.7).
  first_seen_scan_id uuid references public.scans (id) on delete set null,
  last_seen_at timestamptz not null,
  -- Trimmed source payload, deleted after 30 days (BR-502).
  raw jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- BR-202: one row per item per source.
  unique (source_type, source_id)
);

create index items_published_at_idx on public.items (published_at desc);
create index items_last_seen_at_idx on public.items (last_seen_at);
create index items_first_seen_scan_id_idx on public.items (first_seen_scan_id);

-- One snapshot per item per scan, so velocity uses real elapsed time. Never updated.
create table public.item_metrics (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items (id) on delete cascade,
  scan_id uuid not null references public.scans (id) on delete cascade,
  captured_at timestamptz not null,
  -- Null when hidden or not provided; never 0 in place of unknown.
  views bigint check (views >= 0),
  likes bigint check (likes >= 0),
  comments bigint check (comments >= 0),
  created_at timestamptz not null default now(),
  unique (item_id, scan_id)
);

create index item_metrics_item_id_captured_at_idx
  on public.item_metrics (item_id, captured_at desc);
create index item_metrics_scan_id_idx on public.item_metrics (scan_id);

-- Candidate niches before AI confirms them. Never updated: an existing candidate is kept as is.
create table public.item_niche_candidates (
  item_id uuid not null references public.items (id) on delete cascade,
  niche_id uuid not null references public.niches (id) on delete cascade,
  -- trending_chart: from the general mostPopular chart, no category filter (plan Q3).
  reason text not null
    check (reason in ('trending_chart', 'category', 'keyword', 'search', 'rss_feed')),
  matched_term text,
  created_at timestamptz not null default now(),
  primary key (item_id, niche_id)
);

create index item_niche_candidates_niche_id_idx on public.item_niche_candidates (niche_id);

-- One row per API call, written right after the call (spec 001 R7). Never updated.
create table public.quota_usage (
  id uuid primary key default gen_random_uuid(),
  source_type text not null check (source_type in ('youtube', 'threads', 'rss')),
  -- BR-102: for YouTube, the date in America/Los_Angeles.
  quota_date date not null,
  operation text not null,
  units integer not null check (units >= 0),
  -- BR-103: lets a job count today's searches per keyword.
  keyword text,
  -- Quota stays recorded even if its scan is removed.
  scan_id uuid references public.scans (id) on delete set null,
  created_at timestamptz not null default now()
);

create index quota_usage_source_type_quota_date_idx on public.quota_usage (source_type, quota_date);
create index quota_usage_quota_date_keyword_idx on public.quota_usage (quota_date, keyword);
create index quota_usage_scan_id_idx on public.quota_usage (scan_id);

create table public.source_health (
  -- e.g. youtube:mostPopular, rss:<url>
  source_key text primary key,
  -- BR-105: alert after repeated failures in a row.
  consecutive_failures integer not null default 0 check (consecutive_failures >= 0),
  last_success_at timestamptz,
  last_failure_at timestamptz,
  last_error text,
  -- Last alert sent (spec 006).
  alerted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- updated_at triggers -------------------------------------------------------------------------

create trigger niches_set_updated_at before update on public.niches
  for each row execute function public.set_updated_at();
create trigger niche_keywords_set_updated_at before update on public.niche_keywords
  for each row execute function public.set_updated_at();
create trigger niche_rss_feeds_set_updated_at before update on public.niche_rss_feeds
  for each row execute function public.set_updated_at();
create trigger app_settings_set_updated_at before update on public.app_settings
  for each row execute function public.set_updated_at();
create trigger scans_set_updated_at before update on public.scans
  for each row execute function public.set_updated_at();
create trigger items_set_updated_at before update on public.items
  for each row execute function public.set_updated_at();
create trigger source_health_set_updated_at before update on public.source_health
  for each row execute function public.set_updated_at();

-- Row level security --------------------------------------------------------------------------

alter table public.niches enable row level security;
alter table public.niche_keywords enable row level security;
alter table public.niche_rss_feeds enable row level security;
alter table public.app_settings enable row level security;
alter table public.scans enable row level security;
alter table public.items enable row level security;
alter table public.item_metrics enable row level security;
alter table public.item_niche_candidates enable row level security;
alter table public.quota_usage enable row level security;
alter table public.source_health enable row level security;

-- The worker reaches these tables as service_role. Granted explicitly so it does not depend on the
-- project's "expose new tables" default.
grant select, insert, update, delete on
  public.niches,
  public.niche_keywords,
  public.niche_rss_feeds,
  public.app_settings,
  public.scans,
  public.items,
  public.item_metrics,
  public.item_niche_candidates,
  public.quota_usage,
  public.source_health
to service_role;
