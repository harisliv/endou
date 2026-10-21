import { cronJobs } from 'convex/server';
import { internal } from './_generated/api';

const crons = cronJobs();

// Connect Strava states live ten minutes; clear the ones nobody came back for.
crons.hourly('sweep expired oauth states', { minuteUTC: 7 }, internal.strava.sweepStates, {});

export default crons;
