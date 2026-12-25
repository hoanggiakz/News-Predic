-- Spec 004 R4, plan §3.3: topics, the items each one groups, and the latest hot score of each topic
-- for each niche. RLS is on with no policy, like every other table: only the worker
-- (service_role) writes here. topic_niches (AI relevance, BR-303) is left to spec 005.

-- BR-207: one row per event; the cluster step rewrites its summary columns on every scan.
create table public.topics (
  id uuid primary key default gen_random_uuid(),
  -- Spec 004 Q6: the earliest RSS headline, or else the earliest item's title.
  title text not null,
  -- Distinct source types among the topic's items (glossary: sourceCoverage).
  source_coverage smallint not null check (source_coverage >= 1),
  item_count integer not null check (item_count >= 1),
  -- Earliest and latest published_at among the items; the latter decides if the topic is open.
  first_seen_at timestamptz not null,
  last_updated_at timestamptz not null,
  created_at timestamptz not null default now(),
  -- data-model.md: tables that are edited carry updated_at.
  updated_at timestamptz not null default now(),
  check (first_seen_at <= last_updated_at)
);

-- For reading the topics that can still take items or be scored (plan P3).
create index topics_last_updated_at_idx on public.topics (last_updated_at desc);

create trigger topics_set_updated_at before update on public.topics
  for each row execute function public.set_updated_at();

-- Spec 004 Q5: an item is assigned once and never moves, so item_id is unique.
create table public.topic_items (
  topic_id uuid not null references public.topics (id) on delete cascade,
  -- BR-502: deleting an item takes its membership with it.
  item_id uuid not null unique references public.items (id) on delete cascade,
  -- The most similar item when this one joined; null for the item that opened the topic.
  matched_item_id uuid references public.items (id) on delete set null,
  -- Title similarity with matched_item_id at assignment time (ADR-003).
  similarity real check (similarity between 0 and 1),
  created_at timestamptz not null default now(),
  primary key (topic_id, item_id)
);

-- For deleting a matched item quickly (on delete set null scans this column).
create index topic_items_matched_item_id_idx on public.topic_items (matched_item_id);

-- Spec 004 Q2: the same shape as item_scores. Each cluster step upserts on (topic_id, niche_id)
-- and then deletes the rows it did not rewrite (plan P4), so only current scores are kept.
create table public.topic_scores (
  topic_id uuid not null references public.topics (id) on delete cascade,
  niche_id uuid not null references public.niches (id) on delete cascade,
  -- The scan whose cluster step computed this row.
  scan_id uuid not null references public.scans (id),
  computed_at timestamptz not null,
  -- BR-204, BR-207: 0-100.
  hot_score smallint not null check (hot_score between 0 and 100),
  -- BR-205: decided from the niche's thresholds at computed_at.
  hot_level text not null check (hot_level in ('instant', 'digest', 'ignore')),
  -- The best item, its parts, the topic's coverage, weights, thresholds and formula version.
  score_breakdown jsonb not null,
  -- When the pair was first scored. The upsert never sends it, so later scores keep it.
  created_at timestamptz not null default now(),
  primary key (topic_id, niche_id)
);

-- For listing a niche's hottest topics (digest, dashboard).
create index topic_scores_niche_id_hot_score_idx on public.topic_scores (niche_id, hot_score desc);
create index topic_scores_scan_id_idx on public.topic_scores (scan_id);

alter table public.topics enable row level security;
alter table public.topic_items enable row level security;
alter table public.topic_scores enable row level security;

grant select, insert, update, delete on public.topics to service_role;
grant select, insert, update, delete on public.topic_items to service_role;
grant select, insert, update, delete on public.topic_scores to service_role;
