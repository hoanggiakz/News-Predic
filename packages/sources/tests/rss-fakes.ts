import { readFileSync } from 'node:fs';

export function rssFixture(name: string): string {
  return readFileSync(new URL(`./fixtures/rss/${name}`, import.meta.url), 'utf8');
}
