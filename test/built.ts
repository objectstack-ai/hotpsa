// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { build } from './kit/app';

/** Before `pnpm test`: builds the app, since the code in `src/logic/` becomes scripts of the app only there, and `bootStack` takes them from the build. */
export default () => build('objectstack.config.ts', 'dist/objectstack.json');
