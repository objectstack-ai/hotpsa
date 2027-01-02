// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

/** The part of `ctx.api` the hooks use. `where` is the one predicate key. */
type Doc = Record<string, unknown>;

export interface HookObjectApi {
  /** `lockRows` holds the rows it answers until the write that runs the hook is saved: who wants to change or hold one waits. */
  find: (q: { where?: Doc; fields?: string[]; orderBy?: { field: string; order: 'asc' | 'desc' }[]; top?: number; lockRows?: boolean }) => Promise<Doc[]>;
  findOne: (q: { where?: Doc; fields?: string[] }) => Promise<Doc | null>;
  /** One record, or several that are saved together. */
  insert: (doc: Doc | Doc[]) => Promise<unknown>;
  update: {
    (doc: Doc & { id: string }, options: { where: Doc }): Promise<unknown>;
    /** The same values for all records that match. */
    (doc: Doc, options: { where: Doc; multi: true }): Promise<unknown>;
  };
  /** Many records, each with values of its own. Each runs its hooks and rules, and one refusal refuses all. */
  updateEach: (list: { where: Doc & { id: string }; data: Doc }[]) => Promise<unknown>;
  delete: (options: { where: Doc }) => Promise<unknown>;
}

export interface HookApi {
  object: (name: string) => HookObjectApi;
}
