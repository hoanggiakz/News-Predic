-- Spec 001 R2, plan §3.3: applies a seed plan built by planNicheSeed (packages/db/src/seed).
-- supabase-js cannot run several statements in one transaction, so the whole plan goes to this
-- function: an RPC call is one transaction, and any exception below rolls all of it back.
-- The plan names niches by slug (BR-603); its shape is NicheSeedPlan in src/seed/types.ts.

create function public.apply_niche_seed(plan jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  affected integer;

  -- A plan made against an older state must fail rather than half apply: every operation has to
  -- touch exactly the rows it names.
  mismatch constant text := 'apply_niche_seed: %s touched %s rows, plan has %s';
begin
  -- Niches ---------------------------------------------------------------------------------------
  insert into public.niches (slug, name, enabled, youtube_category_ids, threshold_instant, threshold_digest)
  select n.slug, n.name, n.enabled, n."youtubeCategoryIds", n."thresholdInstant", n."thresholdDigest"
  from jsonb_to_recordset(coalesce(plan -> 'createNiches', '[]')) as n(
    slug text, name text, enabled boolean, "youtubeCategoryIds" text[],
    "thresholdInstant" smallint, "thresholdDigest" smallint
  );

  update public.niches as t
  set name = u.name,
      enabled = u.enabled,
      youtube_category_ids = u."youtubeCategoryIds",
      threshold_instant = u."thresholdInstant",
      threshold_digest = u."thresholdDigest"
  from jsonb_to_recordset(coalesce(plan -> 'updateNiches', '[]')) as u(
    slug text, name text, enabled boolean, "youtubeCategoryIds" text[],
    "thresholdInstant" smallint, "thresholdDigest" smallint
  )
  where t.slug = u.slug;
  get diagnostics affected = row_count;
  if affected <> jsonb_array_length(coalesce(plan -> 'updateNiches', '[]')) then
    raise exception using message = format(mismatch, 'updateNiches', affected,
      jsonb_array_length(coalesce(plan -> 'updateNiches', '[]')));
  end if;

  -- BR-603: a niche gone from the YAML is disabled, never deleted.
  update public.niches
  set enabled = false
  where slug in (select jsonb_array_elements_text(coalesce(plan -> 'disableNiches', '[]')));
  get diagnostics affected = row_count;
  if affected <> jsonb_array_length(coalesce(plan -> 'disableNiches', '[]')) then
    raise exception using message = format(mismatch, 'disableNiches', affected,
      jsonb_array_length(coalesce(plan -> 'disableNiches', '[]')));
  end if;

  -- Keywords -------------------------------------------------------------------------------------
  delete from public.niche_keywords as k
  using public.niches as n,
    jsonb_to_recordset(coalesce(plan -> 'removeKeywords', '[]')) as r(slug text, term text, kind text)
  where k.niche_id = n.id and n.slug = r.slug and k.term = r.term and k.kind = r.kind;

  insert into public.niche_keywords (niche_id, term, kind, priority)
  select n.id, a.term, a.kind, a.priority
  from jsonb_to_recordset(coalesce(plan -> 'addKeywords', '[]'))
    as a(slug text, term text, kind text, priority text)
  join public.niches as n on n.slug = a.slug;
  get diagnostics affected = row_count;
  if affected <> jsonb_array_length(coalesce(plan -> 'addKeywords', '[]')) then
    raise exception using message = format(mismatch, 'addKeywords', affected,
      jsonb_array_length(coalesce(plan -> 'addKeywords', '[]')));
  end if;

  update public.niche_keywords as k
  set priority = u.priority
  from public.niches as n,
    jsonb_to_recordset(coalesce(plan -> 'updateKeywords', '[]'))
      as u(slug text, term text, kind text, priority text)
  where k.niche_id = n.id and n.slug = u.slug and k.term = u.term and k.kind = u.kind;
  get diagnostics affected = row_count;
  if affected <> jsonb_array_length(coalesce(plan -> 'updateKeywords', '[]')) then
    raise exception using message = format(mismatch, 'updateKeywords', affected,
      jsonb_array_length(coalesce(plan -> 'updateKeywords', '[]')));
  end if;

  -- RSS feeds ------------------------------------------------------------------------------------
  delete from public.niche_rss_feeds as f
  using public.niches as n,
    jsonb_to_recordset(coalesce(plan -> 'removeRssFeeds', '[]')) as r(slug text, url text)
  where f.niche_id = n.id and n.slug = r.slug and f.url = r.url;

  insert into public.niche_rss_feeds (niche_id, name, url, enabled)
  select n.id, a.name, a.url, a.enabled
  from jsonb_to_recordset(coalesce(plan -> 'addRssFeeds', '[]'))
    as a(slug text, name text, url text, enabled boolean)
  join public.niches as n on n.slug = a.slug;
  get diagnostics affected = row_count;
  if affected <> jsonb_array_length(coalesce(plan -> 'addRssFeeds', '[]')) then
    raise exception using message = format(mismatch, 'addRssFeeds', affected,
      jsonb_array_length(coalesce(plan -> 'addRssFeeds', '[]')));
  end if;

  update public.niche_rss_feeds as f
  set name = u.name, enabled = u.enabled
  from public.niches as n,
    jsonb_to_recordset(coalesce(plan -> 'updateRssFeeds', '[]'))
      as u(slug text, name text, url text, enabled boolean)
  where f.niche_id = n.id and n.slug = u.slug and f.url = u.url;
  get diagnostics affected = row_count;
  if affected <> jsonb_array_length(coalesce(plan -> 'updateRssFeeds', '[]')) then
    raise exception using message = format(mismatch, 'updateRssFeeds', affected,
      jsonb_array_length(coalesce(plan -> 'updateRssFeeds', '[]')));
  end if;

  -- App settings: only the keys the plan names; other keys are never touched ----------------------
  insert into public.app_settings (key, value)
  select s.key, s.value
  from jsonb_to_recordset(coalesce(plan -> 'upsertAppSettings', '[]')) as s(key text, value jsonb)
  on conflict (key) do update set value = excluded.value;
end;
$$;

-- Only the seed command (secret key, service_role) may run it. Postgres grants EXECUTE to PUBLIC
-- by default and Supabase exposes public functions over the Data API, so close that first.
revoke execute on function public.apply_niche_seed(jsonb) from public, anon, authenticated;
grant execute on function public.apply_niche_seed(jsonb) to service_role;
