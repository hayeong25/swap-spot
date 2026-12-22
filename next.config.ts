import type { NextConfig } from 'next';

const config: NextConfig = {
  outputFileTracingIncludes: {
    '/docs/assets/*': ['node_modules/swagger-ui-dist/swagger-ui-bundle.js'],
  },
};
export default config;
