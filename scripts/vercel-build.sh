#!/bin/sh
# The Convex Marketplace integration supplies the deployment key. Vercel serves only apps/web/dist.
set -eu
cd apps/web
pnpm exec convex deploy --cmd 'pnpm run build' --cmd-url-env-var-name VITE_CONVEX_URL
