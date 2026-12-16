import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useAuth } from '../../app/auth';
import { signInUrl } from '../../lib/authkit';

export const Route = createFileRoute('/auth/sign-in')({ component: SignIn });

function SignIn() {
  const { client, isLoading } = useAuth();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!client) return;
    void signInUrl(client, new URLSearchParams(location.search).get('provider'))
      .then((url) => location.replace(url))
      .catch(() => setFailed(true));
  }, [client]);
  if (failed || (!isLoading && !client)) {
    return (
      <p className="p-6">
        Sign-in is unavailable. <a href="/">Return to endou</a>
      </p>
    );
  }
  return <p className="p-6">Opening sign-in…</p>;
}
