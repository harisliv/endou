import { createFileRoute } from '@tanstack/react-router';
import { Privacy } from '../app/legal/Privacy';

// The build also writes this page as a static file with no script (legalPages.tsx), which a direct visit gets.
export const Route = createFileRoute('/privacy')({ component: Privacy });
