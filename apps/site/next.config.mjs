import { fileURLToPath } from 'node:url';
import { createMDX } from 'fumadocs-mdx/next';

/** @type {import('next').NextConfig} */
const config = {
  // Plain files, no server.
  output: 'export',
  images: { unoptimized: true },
  // Two lockfiles are above this file. Without this line Next takes the one of HotPSA for its own.
  turbopack: { root: fileURLToPath(new URL('.', import.meta.url)) },
};

export default createMDX()(config);
