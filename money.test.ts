// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { expect, test } from 'vitest';
import { roundToCent } from './src/logic/money.js';

/** `cents` an hour for `hundredths` of an hour, in whole numbers alone: half a cent goes up. */
const byHand = (cents: number, hundredths: number): number => Math.floor((cents * hundredths + 50) / 100) / 100;

test('half a cent goes up, as by hand', () => {
  // The two lines of #47, its third one that came out right before, and the smallest half cent.
  expect([40.15 * 1.5, 301.4 / 8, 175.5 * 6.25, 0.01 * 0.5].map(roundToCent)).toEqual([60.23, 37.68, 1096.88, 0.01]);
});

test('every rate and every length of a day comes out as in whole numbers, and below zero as its mirror', () => {
  const wrong: string[] = [];
  let halves = 0;
  const check = (cents: number, hundredths: number) => {
    const amount = (cents / 100) * (hundredths / 100);
    const expected = byHand(cents, hundredths);
    if ((cents * hundredths) % 100 === 50) halves += 1;
    if (roundToCent(amount) !== expected || roundToCent(-amount) + expected !== 0) wrong.push(`${cents / 100} x ${hundredths / 100}`);
  };
  // 40.00 to 199.95 in steps of 0.05 for quarters of an hour, as #47 counted them; then any cents, and every hundredth of an hour.
  for (let cents = 4000; cents < 20000; cents += 5) for (let hundredths = 25; hundredths <= 2400; hundredths += 25) check(cents, hundredths);
  for (let cents = 1; cents < 30000; cents += 97) for (let hundredths = 25; hundredths <= 2400; hundredths += 1) check(cents, hundredths);
  // And amounts as large as a contract.
  for (let cents = 99_999_901; cents < 100_000_000; cents += 1) for (let hundredths = 25; hundredths <= 2400; hundredths += 25) check(cents, hundredths);
  expect(wrong.slice(0, 5), `${wrong.length} are wrong`).toEqual([]);
  expect(halves).toBeGreaterThan(10_000);
});

test('the error of a sum goes, a real part of a cent stays', () => {
  expect([0.1 + 0.2, 0.1 + 0.2 - 0.3, 0, -0, -0.004].map(roundToCent)).toEqual([0.3, 0, 0, 0, 0]);
  expect([60.2249, 60.2251, -60.2249, -60.2251].map(roundToCent)).toEqual([60.22, 60.23, -60.22, -60.23]);
});
