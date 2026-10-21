#!/bin/sh
# Vercel build: push the Convex functions, then build the app against that deployment.
# CONVEX_DEPLOY_KEY comes from the Convex Marketplace integration (Production and Preview).
# Nitro picks its Vercel preset from VERCEL=1 and writes apps/web/.vercel/output;
# the Vercel project builds from the repo root, so the output moves up there.
set -eu
cd apps/web
npx convex deploy --cmd 'npx --yes pnpm@12.14.0 run build'
rm -rf ../../.vercel/output
mkdir -p ../../.vercel
mv .vercel/output ../../.vercel/output
