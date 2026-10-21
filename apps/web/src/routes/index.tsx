import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "@workos/authkit-tanstack-react-start/client";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";

export const Route = createFileRoute("/")({
  ssr: false,
  component: Home,
});

function Home() {
  const { user, signOut } = useAuth();
  const identity = useQuery(api.users.identity);
  return (
    <main className="p-6 font-sans">
      <h1 className="text-2xl font-bold">endou</h1>
      {user ? (
        <>
          <p>Signed in as {user.email}</p>
          <pre data-testid="identity">{JSON.stringify(identity ?? null)}</pre>
          <button type="button" onClick={() => void signOut()}>
            Sign out
          </button>
        </>
      ) : (
        <a href="/auth/sign-in">Sign in</a>
      )}
    </main>
  );
}
