import { createFileRoute } from '@tanstack/react-router';
import { getSignInUrl } from '@workos/authkit-tanstack-react-start';

/** Apple and Google skip AuthKit's chooser and go straight to the provider; anything else gets AuthKit (email, passkey). */
const PROVIDERS: Record<string, string> = { apple: 'AppleOAuth', google: 'GoogleOAuth' };

export const Route = createFileRoute('/auth/sign-in')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const params = new URL(request.url).searchParams;
        const returnPathname = params.get('returnPathname');
        const url = new URL(await getSignInUrl(returnPathname ? { data: { returnPathname } } : undefined));
        const provider = PROVIDERS[params.get('provider') ?? ''];
        if (provider) {
          url.searchParams.set('provider', provider);
          // WorkOS rejects a screen hint with any provider but authkit.
          url.searchParams.delete('screen_hint');
        }
        return new Response(null, { status: 307, headers: { Location: url.toString() } });
      },
    },
  },
});
