package app.endou;

import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import androidx.browser.customtabs.CustomTabsIntent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * The native half of sign-in (apps/web/src/lib/native/plugin.ts): the system sign-in sheet (Custom Tabs) and
 * secrets encrypted with a key that never leaves the Android Keystore. The OAuth logic stays in TypeScript.
 */
@CapacitorPlugin(name = "EndouAuth")
public class EndouAuthPlugin extends Plugin {

    private static final String KEY_ALIAS = "endou.auth";
    private static final String PREFS = "endou.auth";

    private PluginCall pending;
    private String expectScheme;
    private String expectHost;
    private String expectPath;
    private boolean tabShown;

    /**
     * Opens the URL in a Custom Tab. The tab's redirect to endou://<domain>/… (or the https App Link) comes back
     * to MainActivity (singleTask) as a new intent; coming back without one means the athlete closed the tab.
     */
    @PluginMethod
    public void openAuthSession(PluginCall call) {
        String url = call.getString("url");
        if (url == null) {
            call.reject("A url is required");
            return;
        }
        if (pending != null) pending.reject("Another sign-in sheet replaced this one", "CANCELLED");
        String httpsHost = call.getString("httpsHost");
        if (httpsHost != null) {
            expectScheme = "https";
            expectHost = httpsHost;
            expectPath = call.getString("httpsPath");
        } else {
            expectScheme = call.getString("callbackScheme");
            expectHost = null;
            expectPath = null;
        }
        if (expectScheme == null) {
            call.reject("A callbackScheme or httpsHost and httpsPath are required");
            return;
        }
        pending = call;
        tabShown = false;
        getActivity().runOnUiThread(() -> {
            try {
                new CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(getActivity(), Uri.parse(url));
            } catch (Exception e) {
                settle(null, "The sign-in sheet could not open: " + e.getMessage(), "FAILED");
            }
        });
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        Uri data = intent == null ? null : intent.getData();
        if (pending == null || data == null || !expectScheme.equals(data.getScheme())) return;
        if (expectHost != null && !expectHost.equals(data.getHost())) return;
        if (expectPath != null && !expectPath.equals(data.getPath())) return;
        settle(data.toString(), null, null);
    }

    @Override
    protected void handleOnPause() {
        if (pending != null) tabShown = true;
    }

    @Override
    protected void handleOnResume() {
        if (pending == null || !tabShown) return;
        // The callback intent arrives before onResume; give it a moment in case it is still on its way.
        new Handler(Looper.getMainLooper()).postDelayed(() -> settle(null, "The sign-in sheet was closed", "CANCELLED"), 600);
    }

    private void settle(String url, String error, String code) {
        PluginCall call = pending;
        if (call == null) return;
        pending = null;
        if (url != null) {
            JSObject result = new JSObject();
            result.put("url", url);
            call.resolve(result);
        } else {
            call.reject(error, code);
        }
    }

    // ---------- secrets: AES-GCM with a Keystore key, ciphertext in private preferences ----------

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, android.content.Context.MODE_PRIVATE);
    }

    private SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(KEY_ALIAS)) return ((KeyStore.SecretKeyEntry) store.getEntry(KEY_ALIAS, null)).getSecretKey();
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(
            new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        );
        return generator.generateKey();
    }

    @PluginMethod
    public void getSecret(PluginCall call) {
        String name = call.getString("key");
        String stored = name == null ? null : prefs().getString(name, null);
        JSObject result = new JSObject();
        if (stored == null) {
            result.put("value", JSObject.NULL);
            call.resolve(result);
            return;
        }
        try {
            String[] parts = stored.split(":", 2);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
            result.put("value", new String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), StandardCharsets.UTF_8));
        } catch (Exception e) {
            // Restored from a backup onto another device, or the key is gone: the secret is unreadable, so forget it.
            prefs().edit().remove(name).apply();
            result.put("value", JSObject.NULL);
        }
        call.resolve(result);
    }

    @PluginMethod
    public void setSecret(PluginCall call) {
        String name = call.getString("key");
        String value = call.getString("value");
        if (name == null || value == null) {
            call.reject("A key and a value are required");
            return;
        }
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key());
            String sealed =
                Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) +
                ":" +
                Base64.encodeToString(cipher.doFinal(value.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
            if (!prefs().edit().putString(name, sealed).commit()) throw new IllegalStateException("not saved");
            call.resolve();
        } catch (Exception e) {
            call.reject("Keystore write failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void removeSecret(PluginCall call) {
        String name = call.getString("key");
        if (name != null) prefs().edit().remove(name).commit();
        call.resolve();
    }
}
