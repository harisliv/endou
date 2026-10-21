import { createFileRoute } from '@tanstack/react-router';
import { App } from '../app/App';
import { usePreferences } from '../app/usePreferences';
import { useSession } from '../app/useSession';

export const Route = createFileRoute('/')({
  // Remotion and WebCodecs are browser-only, so server rendering buys nothing here.
  ssr: false,
  component: Home,
});

function Home() {
  const session = useSession();
  const [prefs, setPrefs] = usePreferences(!!session.account);
  return <App session={session} prefs={prefs} setPrefs={setPrefs} />;
}
