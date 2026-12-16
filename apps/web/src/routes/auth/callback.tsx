import { createFileRoute, Navigate } from '@tanstack/react-router';
import { useAuth } from '../../app/auth';

export const Route = createFileRoute('/auth/callback')({ component: Callback });

function Callback() {
  // AuthKit exchanges the code with its PKCE verifier while initializing on this path.
  const { user, isLoading } = useAuth();
  if (isLoading) return <p className="p-6">Signing in…</p>;
  if (!user)
    return (
      <p className="p-6">
        Sign-in didn’t finish. <a href="/">Try again</a>
      </p>
    );
  return <Navigate to="/" replace />;
}
