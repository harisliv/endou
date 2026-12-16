// The website's public domain, from site.json: the one value to change when endou moves (docs/launch/domain.md).
// scripts/vercel-build.sh reads the same file for convex.json's WorkOS settings.

import { domain } from '../../site.json';

export const SITE_DOMAIN: string = domain;
export const SITE_ORIGIN = `https://${SITE_DOMAIN}`;

/** PKCE and the Strava return trip need the same origin that started sign-in. */
export function webOrigin() {
  return import.meta.env.VITE_VERCEL_ENV === 'production' ? SITE_ORIGIN : location.origin;
}
