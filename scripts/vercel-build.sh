#!/bin/sh
# Vercel build: push the Convex functions, then build the static app (apps/web/dist) against that deployment.
# CONVEX_DEPLOY_KEY comes from the Convex Marketplace integration (Production and Preview).
set -eu
cd apps/web
# The public domain (site.json) fills the WorkOS URLs in convex.json.
SITE_DOMAIN=$(node -p "require('./site.json').domain")
export SITE_DOMAIN
pnpm exec convex deploy --cmd 'sh ../../scripts/web-build.sh' --cmd-url-env-var-name VITE_CONVEX_URL
