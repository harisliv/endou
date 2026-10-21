// The lap roles the athlete confirmed for the picked story: kept in Convex when signed in, else only for this
// visit (dev's ?demo). Null until confirmed, which is what opens the workout sheet by itself.

import type { LapRole } from '@endou/core/model';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { api } from '../../convex/_generated/api';
import type { Picked } from './feed';

export type Workout = {
  /** The confirmed roles, or null; undefined while they load. */
  roles: readonly LapRole[] | null | undefined;
  save: (roles: LapRole[]) => void;
};

export function useWorkout(picked: Picked | null): Workout {
  const { isAuthenticated } = useConvexAuth();
  // The sample has no Strava ids and nothing to confirm.
  const key = picked && picked.ids.length > 0 ? picked.ids.join('+') : null;
  const remote = useQuery(api.workouts.get, isAuthenticated && key ? { activities: key } : 'skip');
  const saveRemote = useMutation(api.workouts.set);
  // This visit's edits show at once, and stay for the visit even if saving fails.
  const [edited, setEdited] = useState<Record<string, LapRole[]>>({});

  if (!key) return { roles: null, save: () => {} };
  return {
    roles: edited[key] ?? (isAuthenticated ? remote : null),
    save: (roles) => {
      setEdited((m) => ({ ...m, [key]: roles }));
      if (isAuthenticated) void saveRemote({ activities: key, roles }).catch(() => {});
    },
  };
}
