// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { beforeEach } from 'vitest';

/**
 * Gives each test of a file weeks of its own, because nobody has more than 24 hours on a day, over all projects, and the tests share their people.
 * Write a day of March or April 2026: the answer is the same day of the week, six weeks further back for each test. Ask inside a test, not beside it.
 */
export const daysOfEachTest = () => {
  let at = 0;
  beforeEach(() => {
    at += 1;
  });
  return (day: string) => new Date(Date.parse(day) - at * 42 * 86_400_000).toISOString().slice(0, 10);
};
