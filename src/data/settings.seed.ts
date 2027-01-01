// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { defineSeed } from '@objectstack/spec/data';
import { Settings } from '../objects/settings.object.js';

/** The one row of settings. It is no sample: closing time needs it. What the company set in it stays. */
export const settings = defineSeed(Settings, {
  mode: 'ignore',
  externalId: 'name',
  records: [{ name: 'Settings', estimate_old_after: 14 }],
});
