#!/bin/sh
# The Convex Marketplace integration supplies the deployment key. Vercel serves only apps/web/dist.
set -eu
cd apps/web
# The public domain (site.json) fills the WorkOS URLs in convex.json.
SITE_DOMAIN=$(node -p "require('./site.json').domain")
export SITE_DOMAIN
pnpm exec convex deploy --cmd 'pnpm run build' --cmd-url-env-var-name VITE_CONVEX_URL
