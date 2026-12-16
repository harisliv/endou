#!/bin/sh
# Vercel build: push the Convex functions, then build the app against that deployment.
# CONVEX_DEPLOY_KEY comes from the Convex Marketplace integration (Production and Preview).
# Nitro picks its Vercel preset from VERCEL=1 and writes apps/web/.vercel/output;
# the Vercel project builds from the repo root, so the output moves up there.
set -eu
cd apps/web
# The public domain (site.json) fills the WorkOS URLs in convex.json.
SITE_DOMAIN=$(node -p "require('./site.json').domain")
export SITE_DOMAIN
npx convex deploy --cmd 'pnpm run build'
rm -rf ../../.vercel/output
mkdir -p ../../.vercel
mv .vercel/output ../../.vercel/output
