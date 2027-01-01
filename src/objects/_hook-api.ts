// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

/** The part of `ctx.api` the hooks use. `where` is the one predicate key. */
type Doc = Record<string, unknown>;

export interface HookObjectApi {
  find: (q: { where?: Doc; fields?: string[]; top?: number }) => Promise<Doc[]>;
  findOne: (q: { where?: Doc; fields?: string[] }) => Promise<Doc | null>;
  insert: (doc: Doc) => Promise<unknown>;
  update: (doc: Doc & { id: string }, options: { where: Doc }) => Promise<unknown>;
}

export interface HookApi {
  object: (name: string) => HookObjectApi;
}
