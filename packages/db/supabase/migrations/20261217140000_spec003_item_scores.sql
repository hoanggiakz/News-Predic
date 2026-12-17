-- Spec 003 R3, plan §3.3: the latest hot score of each item for each candidate niche.
-- RLS is on with no policy, like every other table: only the worker (service_role) writes here.

-- Each score step upserts on (item_id, niche_id), so only the latest score is kept (spec 003 Q5).
create table public.item_scores (
  item_id uuid not null references public.items (id) on delete cascade,
  niche_id uuid not null references public.niches (id) on delete cascade,
  -- The scan whose score step computed this row.
  scan_id uuid not null references public.scans (id),
  computed_at timestamptz not null,
  -- BR-204: 0-100.
  hot_score smallint not null check (hot_score between 0 and 100),
  -- BR-205: decided from the niche's thresholds at computed_at.
  hot_level text not null check (hot_level in ('instant', 'digest', 'ignore')),
  -- Parts, weights, thresholds and formula version, so a score can be explained later.
  score_breakdown jsonb not null,
  -- When the pair was first scored. The upsert never sends it, so later scores keep it.
  created_at timestamptz not null default now(),
  primary key (item_id, niche_id)
);

-- For listing a niche's hottest items (dashboard, digest).
create index item_scores_niche_id_hot_score_idx on public.item_scores (niche_id, hot_score desc);
create index item_scores_scan_id_idx on public.item_scores (scan_id);

alter table public.item_scores enable row level security;

grant select, insert, update, delete on public.item_scores to service_role;
