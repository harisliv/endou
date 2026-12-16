import { createFileRoute } from '@tanstack/react-router';
import { Terms } from '../app/legal/Terms';

// The build also writes this page as a static file with no script (legalPages.tsx), which a direct visit gets.
export const Route = createFileRoute('/terms')({ component: Terms });
