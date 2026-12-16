import { createFileRoute } from '@tanstack/react-router';
import { App } from '../app/App';
import { PremiumProvider } from '../app/premium';
import { usePreferences } from '../app/usePreferences';
import { useSession } from '../app/useSession';

export const Route = createFileRoute('/')({
  component: Home,
});

function Home() {
  const session = useSession();
  const [prefs, setPrefs] = usePreferences(!!session.account);
  return (
    <PremiumProvider>
      <App session={session} prefs={prefs} setPrefs={setPrefs} />
    </PremiumProvider>
  );
}
