import type { NextConfig } from 'next';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const config: NextConfig = {
  transpilePackages: ['@mirova/shared'],
  // Keep the server on Yjs's single CommonJS entry point. Next otherwise
  // bundles both its ESM and CJS builds into separate server route chunks.
  serverExternalPackages: ['yjs'],
  webpack(webpackConfig, { isServer }) {
    if (!isServer) {
      // Hocuspocus, y-indexeddb, and the editors all use this same browser
      // runtime, even when their package export maps select different formats.
      webpackConfig.resolve.alias = {
        ...webpackConfig.resolve.alias,
        'yjs$': require.resolve('yjs'),
      };
    }
    return webpackConfig;
  },
};
export default config;
