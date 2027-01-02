// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from './kit/app';

/** Before `pnpm test:postgres`: builds the app once, and `startApp` gives each file a copy. Another config file is still built where it is asked for. */
export default async () => {
  const folder = await mkdtemp(join(tmpdir(), 'hotpsa-built-'));
  const remove = () => rm(folder, { recursive: true, force: true });
  const artifact = join(folder, 'objectstack.json');
  await build('objectstack.config.ts', artifact).catch(async (error) => {
    await remove();
    throw error;
  });
  process.env.VITEST_BUILT_APP = artifact;
  return remove;
};
