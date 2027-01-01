import { readFileSync } from 'node:fs';
import { MarketplaceBusinessFunctionsSchema, TemplateManifestSchema } from '@objectstack/spec/marketplace';
import { expect, it } from 'vitest';
import config from './objectstack.config.js';
import pkg from './package.json' with { type: 'json' };

// What the marketplace shows about HotPSA. A published id can never be changed, and the marketplace refuses a listing without a readme,
// an icon or a business function, so each is checked here and not first by a publish.
const listing = JSON.parse(readFileSync('objectstack.manifest.json', 'utf8'));

it('describes this app, in the form the marketplace takes', () => {
  const parsed = TemplateManifestSchema.safeParse(listing);
  expect(parsed.error?.issues).toBeUndefined();
  expect(MarketplaceBusinessFunctionsSchema.safeParse(listing.businessFunctions).success).toBe(true);
  expect(listing.manifestId).toBe('app.objectstack.hotpsa');
  expect(config.manifest?.id).toBe(listing.manifestId);
  expect(config.manifest?.version).toBe(pkg.version);
});

it('has the readme and the icon it names', () => {
  expect(readFileSync(listing.readmePath, 'utf8')).toMatch(/^# HotPSA\n/);
  const icon = listing.iconUrl.replace('https://raw.githubusercontent.com/objectstack-ai/hotpsa/main/', '');
  expect(readFileSync(icon, 'utf8')).toMatch(/^<svg /);
});
