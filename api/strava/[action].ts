// Vercel Function for every /api/strava/* route; the logic lives in server/strava.ts.
import { handleStrava } from '../../server/strava.js';

export function GET(request: Request) {
  return handleStrava(request, process.env);
}

export function POST(request: Request) {
  return handleStrava(request, process.env);
}
