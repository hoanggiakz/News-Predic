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

  it('BR-202: keeps one item per source', () => {
    expect(sql).toContain('unique (source_type, source_id)');
  });

  it('allows every niche candidate reason, including trending_chart', () => {
    expect(sql).toContain(
      "check (reason in ('trending_chart', 'category', 'keyword', 'search', 'rss_feed'))",
    );
  });
});
