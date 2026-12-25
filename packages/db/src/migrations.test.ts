import { readFileSync, readdirSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

// Static checks on the SQL itself; whether it runs is checked against the real project (spec 001 §6).
const MIGRATIONS_DIR = new URL('../supabase/migrations/', import.meta.url);

function readMigrations(): string {
  return readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => readFileSync(new URL(name, MIGRATIONS_DIR), 'utf8'))
    .join('\n');
}

function createdTables(sql: string): string[] {
  return [...sql.matchAll(/^create table public\.(\w+)/gmu)].map((match) => match[1] ?? '');
}

const SPEC_001_TABLES = [
  'niches',
  'niche_keywords',
  'niche_rss_feeds',
  'app_settings',
  'scans',
  'items',
  'item_metrics',
  'item_niche_candidates',
  'quota_usage',
  'source_health',
];

function tableDefinition(sql: string, table: string): string {
  return (
    new RegExp(`^create table public\\.${table} \\(\\n[\\s\\S]*?^\\);`, 'mu').exec(sql)?.[0] ?? ''
  );
}

describe('migrations', () => {
  const sql = readMigrations();

  it('creates every table spec 001 lists', () => {
    const tables = createdTables(sql);
    expect(SPEC_001_TABLES.filter((table) => !tables.includes(table))).toEqual([]);
  });

  it('enables row level security on every table it creates', () => {
    const withoutRls = createdTables(sql).filter(
      (table) => !sql.includes(`alter table public.${table} enable row level security;`),
    );
    expect(withoutRls).toEqual([]);
  });

  it('creates item_scores for spec 003, one row per item and niche', () => {
    expect(createdTables(sql)).toContain('item_scores');
    const table = tableDefinition(sql, 'item_scores');
    expect(table).toContain('primary key (item_id, niche_id)');
    // data-model.md: every table has created_at.
    expect(table).toContain('created_at timestamptz not null default now()');
    expect(table).toContain('item_id uuid not null references public.items (id) on delete cascade');
    expect(table).toContain(
      'niche_id uuid not null references public.niches (id) on delete cascade',
    );
  });

  it('BR-204, BR-205: limits item_scores to a 0-100 score and the three hot levels', () => {
    const table = tableDefinition(sql, 'item_scores');
    expect(table).toContain('check (hot_score between 0 and 100)');
    expect(table).toContain("check (hot_level in ('instant', 'digest', 'ignore'))");
  });

  it('creates the spec 004 topic tables, each with created_at', () => {
    expect(createdTables(sql)).toEqual(
      expect.arrayContaining(['topics', 'topic_items', 'topic_scores']),
    );
    for (const table of ['topics', 'topic_items', 'topic_scores']) {
      expect(tableDefinition(sql, table)).toContain(
        'created_at timestamptz not null default now()',
      );
    }
    // data-model.md: topics is rewritten on every scan, so it keeps updated_at current.
    expect(tableDefinition(sql, 'topics')).toContain(
      'updated_at timestamptz not null default now()',
    );
    expect(sql).toContain('create trigger topics_set_updated_at before update on public.topics');
  });

  it('BR-207: puts each item in exactly one topic, and drops it with the topic or the item', () => {
    const table = tableDefinition(sql, 'topic_items');
    expect(table).toContain('primary key (topic_id, item_id)');
    expect(table).toContain(
      'topic_id uuid not null references public.topics (id) on delete cascade',
    );
    expect(table).toContain(
      'item_id uuid not null unique references public.items (id) on delete cascade',
    );
    expect(table).toContain('matched_item_id uuid references public.items (id) on delete set null');
    expect(table).toContain('check (similarity between 0 and 1)');
  });

  it('BR-204, BR-205: keeps one topic score per topic and niche, 0-100, three hot levels', () => {
    const table = tableDefinition(sql, 'topic_scores');
    expect(table).toContain('primary key (topic_id, niche_id)');
    expect(table).toContain(
      'topic_id uuid not null references public.topics (id) on delete cascade',
    );
    expect(table).toContain(
      'niche_id uuid not null references public.niches (id) on delete cascade',
    );
    expect(table).toContain('check (hot_score between 0 and 100)');
    expect(table).toContain("check (hot_level in ('instant', 'digest', 'ignore'))");
  });

  it('keeps topic counts positive and its time span in order', () => {
    const table = tableDefinition(sql, 'topics');
    expect(table).toContain('check (source_coverage >= 1)');
    expect(table).toContain('check (item_count >= 1)');
    expect(table).toContain('check (first_seen_at <= last_updated_at)');
  });

  it('BR-202: keeps one item per source', () => {
    expect(sql).toContain('unique (source_type, source_id)');
  });

  it('allows every niche candidate reason, including trending_chart', () => {
    expect(sql).toContain(
      "check (reason in ('trending_chart', 'category', 'keyword', 'search', 'rss_feed'))",
    );
  });
});
