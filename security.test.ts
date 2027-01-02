import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import config from './objectstack.config.js';
import { ACCESS, ACTS, allFields, ASKED, COLLABORATION, EXPORTERS, fieldsFor, HISTORY, POSITIONS, READERS, TOTALS_ALONE, unknownField, type Group, type Position } from './test/postgres/access.table';

/**
 * What `src/security` declares, compared with the table of who may see what. It runs in a second and says what is missing. That the running app
 * keeps to it is tried in `test/postgres/access.test.ts`.
 */
type Bits = Record<string, any>;
const objects = config.objects as unknown as { name: string; sharingModel: string; fields: Record<string, { requiredPermissions?: string[] }> }[];
const sets = config.permissions as unknown as { name: string; objects: Record<string, Bits>; fields: Record<string, Bits> }[];
const handedOut = config.positions as unknown as { name: string; permissionSets: string[] }[];
const positions = Object.keys(POSITIONS) as Position[];
const setOf = (position: Position) => sets.find((set) => set.name === POSITIONS[position].set)!;
/** What a set gives that says nothing. */
const NOTHING = { allowCreate: false, allowRead: false, allowEdit: false, allowDelete: false, allowTransfer: false, viewAllRecords: false, modifyAllRecords: false };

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

  it('has a capability of the app, with its name for the administrator, behind each that a field or an action asks for', () => {
    const declared = (config.capabilities ?? []) as { name: string; label?: string; description?: string }[];
    expect(declared.map(({ name }) => name).sort(), 'the capabilities in objectstack.config.ts').toEqual([...Object.values(ASKED), ...Object.keys(ACTS)].sort());
    for (const { name, label, description } of declared) expect(label && description, `label and description of ${name}`).toBeTruthy();
  });

  it('closes prices and cost on the object itself, for whoever holds no permission set', () => {
    for (const { name, fields } of objects) {
      for (const [group, names] of Object.entries(ACCESS[name].fields)) {
        const asked = ASKED[group as Group];
        for (const field of names) expect(fields[field].requiredPermissions ?? [], `requiredPermissions of ${name}.${field}`).toEqual(asked ? [asked] : []);
      }
    }
  });
});

it('the positions and the permission sets are those of the table, and each position hands out its own set', () => {
  const given = Object.fromEntries(handedOut.map(({ name, permissionSets }) => [name, permissionSets]));
  expect(given, 'src/positions/index.ts').toEqual(Object.fromEntries(Object.values(POSITIONS).map(({ position, set }) => [position, [set]])));
  expect(handedOut.length, 'src/positions/index.ts').toBe(positions.length);
  expect(sets.map((set) => set.name).sort(), 'src/security/index.ts').toEqual(Object.values(POSITIONS).map(({ set }) => set).sort());
});

describe.each(positions)('the permission set of %s', (position) => {
  const set = setOf(position);

  it('allows on each object what the table allows, and no more', () => {
    for (const { name, sharingModel } of objects) {
      const { create, read, edit, delete: remove, also } = ACCESS[name].rights[position];
      if (read === 'none') {
        expect(set.objects[name], `${set.name} on ${name}`).toBeUndefined();
        continue;
      }
      // Whose records of a private object it reaches is said, and not left to what the platform takes when nothing is said.
      const reach = sharingModel !== 'private' ? {} : read === 'all' ? { viewAllRecords: true } : { readScope: 'own' };
      expect({ allowExport: false, ...set.objects[name] }, `${set.name} on ${name}`).toEqual({
        ...NOTHING, allowCreate: !!create, allowRead: true, allowEdit: !!edit, allowDelete: !!remove, allowExport: EXPORTERS.includes(position), ...reach, ...also,
      });
    }
  });

  it('opens of the platform what the table names, and gives no right of another kind', () => {
    const more = Object.keys(set.objects).filter((name) => !(name in ACCESS) && !(name in COLLABORATION));
    expect(more, `${set.name} opens objects that test/postgres/access.table.ts does not name; they may hold cost, see COLLABORATION there`).toEqual([]);
    for (const [name, rights] of Object.entries(COLLABORATION)) expect(set.objects[name], `${set.name} on ${name}`).toEqual({ ...NOTHING, ...rights });
    const { name, label, description, objects, fields, systemPermissions = [], rowLevelSecurity = [], ...rest } = set as Bits;
    const only = Object.entries(ACCESS).flatMap(([object, { rights }]) => (rights[position].only ?? []).map((one) => ({ object, enabled: true, ...one })));
    const history = HISTORY.only[HISTORY.approvalsAlone.positions.includes(position) ? 'approvals' : 'all'].map((one) => ({ object: 'sys_activity', enabled: true, ...one }));
    expect(rowLevelSecurity.map(({ name: _, label: __, ...policy }: Bits) => policy), `rowLevelSecurity of ${name}`).toEqual([...only, ...history]);
    expect(rest, `what else ${name} gives`).toEqual({ isDefault: false });
    const sees = Object.entries(ASKED).filter(([group]) => (READERS[group as Group] as Position[]).includes(position)).map(([, asked]) => asked);
    const does = Object.keys(ACTS).filter((asked) => ACTS[asked].includes(position));
    expect([...systemPermissions].sort(), `systemPermissions of ${name}`).toEqual([...sees, ...does].sort());
  });

  it('says for every field that is not for everybody whether it opens it', () => {
    for (const { name } of objects) {
      const open = fieldsFor(name, [position]);
      for (const field of allFields(name)) {
        const { rollupSourceUnreadableReason, ...rights } = set.fields[`${name}.${field}`] ?? {};
        const said = `${name}.${field}` in set.fields ? rights : undefined;
        expect(!!rollupSourceUnreadableReason, `the reason in ${set.name} on ${name}.${field}`).toBe(!!TOTALS_ALONE[`${name}.${field}`]?.includes(position));
        if (ACCESS[name].fields.everyone?.includes(field)) expect(said, `${set.name} on ${name}.${field}`).toBeUndefined();
        else expect(said, `${set.name} on ${name}.${field}`).toEqual({ readable: open.includes(field), editable: open.includes(field) });
      }
    }
    const known = objects.flatMap(({ name }) => allFields(name).map((field) => `${name}.${field}`));
    expect(Object.keys(set.fields).filter((field) => !known.includes(field)), `fields in ${set.name} that no object has`).toEqual([]);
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
