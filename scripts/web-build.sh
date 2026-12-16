#!/bin/sh
# Runs inside `convex deploy` (scripts/vercel-build.sh), from apps/web, with VITE_CONVEX_URL set to the
# deployment it is pushing to. The browser signs in with that deployment's WorkOS client id, because Convex
# only accepts tokens issued for it (convex/auth.config.ts). The id is public; the API key never leaves Convex.
# Each preview deployment gets its own WorkOS environment, so the id is read from Convex, not from Vercel.
set -eu
name=$(node -p "new URL(process.env.VITE_CONVEX_URL).hostname.split('.')[0]")
# Name the deployment: with a preview deploy key and no name, the CLI could pick another deployment.
if id=$(pnpm exec convex env get WORKOS_CLIENT_ID --deployment "$name" 2>/dev/null) && [ -n "$id" ]; then
  WORKOS_CLIENT_ID=$id
  echo "WorkOS client id: from Convex deployment $name"
elif [ -n "${WORKOS_CLIENT_ID:-}" ]; then
  echo "WorkOS client id: from the build environment (could not read it from Convex $name)"
else
  WORKOS_CLIENT_ID=
  echo "WorkOS client id: none, so this build has no sign-in (?demo still works on previews)"
fi
export WORKOS_CLIENT_ID
pnpm run build
