import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '../../app/auth';
import { isNativeApp } from '../../lib/native/plugin';

export const Route = createFileRoute('/auth/sign-in')({ component: SignIn });

function SignIn() {
  const { client, isLoading } = useAuth();
  const navigate = useNavigate();
  const [failed, setFailed] = useState(false);
  const started = useRef(false);
  useEffect(() => {
    if (!client || started.current) return;
    started.current = true;
    // The website leaves for AuthKit here; the apps open it in the system sheet and come back signed in or not.
    // Only the two social buttons bypass the chooser.
    client.signIn(new URLSearchParams(location.search).get('provider')).then(
      // The website is already on its way to AuthKit.
      () => void (isNativeApp() && navigate({ to: '/', replace: true })),
      (e: unknown) => {
        if (!isNativeApp()) return setFailed(true);
        // The apps go back to the start screen; closing the sheet is not an error worth a message.
        if ((e as { reason?: string }).reason !== 'cancelled') toast.error('Sign-in didn’t finish. Try again.');
        void navigate({ to: '/', replace: true });
      },
    );
  }, [client, navigate]);
  if (failed || (!isLoading && !client)) {
    return (
      <p className="p-6">
        Sign-in didn’t finish. <a href="/">Return to endou</a>
      </p>
    );
  }
  return <p className="p-6">Opening sign-in…</p>;
}
