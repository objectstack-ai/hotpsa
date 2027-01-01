import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import config from './objectstack.config.js';
import { ACCESS, allFields, EXPORTERS, fieldsFor, POSITIONS, unknownField, type Position } from './test/postgres/access.table';

/**
 * What `src/security` declares, compared with the table of who may see what. It runs in a second and says what is missing. That the running app
 * keeps to it is tried in `test/postgres/access.test.ts`.
 */
type Bits = Record<string, any>;
const objects = config.objects as unknown as { name: string; sharingModel: string; fields: Record<string, { readonly?: boolean }> }[];
const sets = config.permissions as unknown as { name: string; objects: Record<string, Bits>; fields: Record<string, Bits> }[];
const positions = Object.keys(POSITIONS) as Position[];
const setOf = (position: Position) => sets.find((set) => set.name === POSITIONS[position].set)!;

describe('the table of who may see what', () => {
  it('holds every object of the app, and every field of each', () => {
    expect(Object.keys(ACCESS).sort(), 'the objects in test/postgres/access.table.ts').toEqual(objects.map((object) => object.name).sort());
    const missing = objects.flatMap((object) =>
      Object.keys(object.fields).filter((field) => field !== 'owner_id' && !allFields(object.name).includes(field)).map((field) => unknownField(object.name, field)),
    );
    expect(missing.join('\n')).toBe('');
  });

  it('names no field twice, and none that is gone', () => {
    for (const { name, fields } of objects) {
      expect([...new Set(allFields(name))], name).toEqual(allFields(name));
      expect(allFields(name).filter((field) => !(field in fields)), name).toEqual([]);
    }
  });
});

describe.each(positions)('the permission set of %s', (position) => {
  const set = setOf(position);

  it('allows on each object what the table allows, and no more', () => {
    for (const { name, sharingModel } of objects) {
      const bits = set.objects[name];
      const rights = ACCESS[name].rights[position];
      expect(
        { create: bits.allowCreate, read: bits.allowRead, edit: bits.allowEdit, delete: bits.allowDelete, export: bits.allowExport ?? false },
        `${set.name} on ${name}`,
      ).toEqual({ create: !!rights.create, read: true, edit: !!rights.edit, delete: !!rights.delete, export: EXPORTERS.includes(position) });
      // Whose records it reaches is said, and not left to what the platform takes when nothing is said.
      if (sharingModel !== 'private') continue;
      const reach = bits.viewAllRecords ? 'all' : bits.readScope;
      expect(reach, `whose records ${set.name} reads of ${name}`).toBe(rights.read === 'all' ? 'all' : 'own');
    }
  });

  it('says for every field that is not for everybody whether it opens it', () => {
    for (const { name } of objects) {
      const open = fieldsFor(name, [position]);
      for (const field of allFields(name)) {
        const said = set.fields[`${name}.${field}`];
        if (ACCESS[name].fields.everyone?.includes(field)) expect(said, `${set.name} on ${name}.${field}`).toBeUndefined();
        else expect(said, `${set.name} on ${name}.${field}`).toEqual({ readable: open.includes(field), editable: open.includes(field) });
      }
    }
  });
});

describe('the files *.rights.ts', async () => {
  const directory = new URL('./src/security/', import.meta.url);
  const files = await Promise.all(
    readdirSync(directory).filter((name) => name.endsWith('.rights.ts')).map(async (name) => {
      const [rights] = Object.values(await import(new URL(name, directory).href)) as Record<Position, Record<string, Bits>>[];
      return { name, rights };
    }),
  );

  it('name an object in one file only, because of two the last one wins without a word', () => {
    const files_of: Record<string, string[]> = {};
    for (const { name, rights } of files) {
      for (const object of new Set(Object.values(rights).flatMap((objects) => Object.keys(objects)))) (files_of[object] ??= []).push(name);
    }
    expect(Object.entries(files_of).filter(([, names]) => names.length > 1)).toEqual([]);
  });

  it('are in every permission set', () => {
    for (const { name, rights } of files) {
      for (const position of positions) expect(setOf(position).objects, `${name} in the set of ${position}`).toMatchObject(rights[position]);
    }
  });
});
