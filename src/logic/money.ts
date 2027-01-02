// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

/**
 * The one way in which HotPSA rounds an amount to the cent: half a cent goes up, and an amount below zero mirrors
 * the one above it, so that a correction takes back what was counted (rules 5 and 10 of `docs/phases/02/design.md`).
 * ⛔ Not `Math.round(v * 100) / 100`: 40.15 × 1.5 is 60.225, which a binary fraction holds as a little less.
 * A number holds 15 decimal digits for certain. What it says after them is an error of the sum, and goes first.
 */
export function roundToCent(amount: number): number {
  const cents = Math.round(Number((Math.abs(amount) * 100).toPrecision(15)));
  return cents === 0 ? 0 : (Math.sign(amount) * cents) / 100;
}
