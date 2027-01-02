import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import config from './objectstack.config.js';

/**
 * The words that people read in the app. *PSA* is a word of the trade that employees do not know, and a position says by its first word which app it
 * belongs to. What the browser makes of it is in `test/browser/names.spec.ts`.
 */
const NOT_SAID = /PSA\b|[Dd]elivery [Ll]ead|\b[Ff]inance\b(?! Partner)/; // *Finance Partner* is a responsibility on a project, and not a position

/** Every text in the app with the place where it stands, and the code of each hook, which holds its messages. */
const textsOf = (value: unknown, place: string, seen = new Set<unknown>()): [string, string][] => {
  if (typeof value === 'string' || typeof value === 'function') return [[place, String(value)]];
  if (typeof value !== 'object' || value === null || seen.has(value)) return [];
  seen.add(value);
  return Object.entries(value).flatMap(([key, one]) => textsOf(one, `${place}.${(one as { name?: string } | null)?.name ?? key}`, seen));
};

it('no text in the app says PSA, or the name of a position as it was', () => {
  const { manifest: _, ...app } = config; // the manifest names the product, which an administrator reads in Setup
  const texts = textsOf(app, 'app');
  expect(texts.some(([, text]) => text.includes('Hours can only be booked')), 'the messages of the hooks are among the texts').toBe(true);
  expect(texts.filter(([, text]) => NOT_SAID.test(text)).map(([place]) => place)).toEqual([]);
});

it('each position begins with Project, and the permission set of the same name has the same label', () => {
  const sets = new Map(config.permissions?.map(({ name, label }) => [name, label]));
  for (const { name, label } of config.positions ?? []) {
    expect(label, name).toMatch(/^Project /);
    if (sets.has(name)) expect(sets.get(name), name).toBe(label);
  }
});

it('a responsibility on a project is not called like a position, but for Project Manager', () => {
  const { options } = config.objects!.find(({ name }) => name === 'psa_project_member')!.fields.responsibility;
  const positions = config.positions?.map(({ label }) => label);
  expect(options?.map(({ label }) => label).filter((label) => positions?.includes(label))).toEqual(['Project Manager']);
});

it.each(['docs/what-it-does.md', 'listing/README.md'])('%s calls the app and the positions what the app calls them', (file) => {
  const text = readFileSync(file, 'utf8');
  const [, rows] = text.match(/^\| Position \| Can \|\n.*\n((?:\|.*\n)+)/m)!;
  const names = [...rows.matchAll(/^\| ([^|]+) \|/gm)].map(([, name]) => name);
  expect(names.sort()).toEqual(config.positions?.map(({ label }) => label).sort());
  expect(text).toContain(`*${config.apps?.[0].label}*`);
  expect(text).not.toMatch(/delivery lead|\bFinance\b/i);
});
