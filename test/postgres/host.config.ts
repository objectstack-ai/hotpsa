import { defineStack } from '@objectstack/spec';

/** A server of a customer before HotPSA is installed into it: what HotPSA requires of the platform, and no app. */
export default defineStack({
  manifest: { id: 'app.test.host', namespace: 'host', version: '1.0.0', type: 'app', name: 'Host', engines: { protocol: '^19' } },
  requires: ['automation', 'triggers', 'approvals', 'sharing'],
});
