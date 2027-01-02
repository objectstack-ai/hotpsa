// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

type Values = Record<string, unknown>;

/** The id in a lookup, which a write holds as text and an expanded read as a record. */
export function idOf(value: unknown): string {
  if (typeof value === 'string') return value;
  const id = (value as Values | null | undefined)?.id;
  return typeof id === 'string' ? id : '';
}

/** The day of a date, or an empty text. */
export function dayOf(value: unknown): string {
  return typeof value === 'string' ? value.slice(0, 10) : '';
}

/** A refusal that the hook or the action declares under `refusals`. */
export function refusal(code: string, more: { reason?: string; params?: Values } = {}): Error {
  return Object.assign(new Error(), { code }, more);
}

/** Administrators, as the platform names them among the positions of a session. */
export function isAdministrator(positions: readonly string[]): boolean {
  return positions.some((one) => ['platform_admin', 'org_owner', 'org_admin'].includes(one));
}
