package app.endou.enginelab;

import android.app.Activity;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Debug;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * A bare Android WebView standing in for the Capacitor shell: no androidx, no Capacitor, one activity.
 * The bench (apps/bench, bundled under assets/www) is served at https://localhost, the way Capacitor
 * serves its web build on Android. Each message the page reports is written to a file on the device
 * (Firebase Test Lab pulls it) and, when the launch gives a "server" extra, also sent on to that
 * server (the CI emulator: http://10.0.2.2:8799).
 *
 *   adb shell am start -n app.endou.enginelab/.MainActivity --es label android-webview --es server http://10.0.2.2:8799
 *
 * Started as a Test Lab game loop it runs every story in assets/stories.txt one after another, as <label>~<story>, and closes after the last: one app session for the whole list.
 */
public class MainActivity extends Activity {
  static final String TAG = "endou-lab";
  private final ExecutorService sender = Executors.newSingleThreadExecutor();
  private WebView web;
  private File results;
  private String server;
  private String shell;
  private boolean testLoop;
  private String label;
  /** The game loop's stories as {name, query}, and which one is running. */
  private final List<String[]> stories = new ArrayList<>();
  private int story = 0;
  private final Handler main = new Handler(Looper.getMainLooper());
  /** A story that never says "done" must not keep the rest from running. */
  private static final long STORY_LIMIT_MS = 240_000;
  private final Runnable next = new Runnable() {
    @Override
    public void run() {
      main.removeCallbacks(this);
      if (++story < stories.size()) loadStory();
      else finish();
    }
  };

  private static final Map<String, String> TYPES = new HashMap<>();
  static {
    TYPES.put("html", "text/html");
    TYPES.put("js", "text/javascript");
    TYPES.put("mjs", "text/javascript");
    TYPES.put("css", "text/css");
    TYPES.put("json", "application/json");
    TYPES.put("woff2", "font/woff2");
    TYPES.put("ttf", "font/ttf");
    TYPES.put("png", "image/png");
    TYPES.put("svg", "image/svg+xml");
    TYPES.put("wasm", "application/wasm");
  }

  @Override
  protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    testLoop = "com.google.intent.action.TEST_LOOP".equals(getIntent().getAction());
    server = getIntent().getStringExtra("server");
    String model = (Build.MANUFACTURER + " " + Build.MODEL).trim();
    label = getIntent().getStringExtra("label");
    if (label == null) label = "phone-" + model.replaceAll("[^A-Za-z0-9]+", "-").toLowerCase();
    String query = getIntent().getStringExtra("query");

    PackageInfo wv = WebView.getCurrentWebViewPackage();
    shell = "{\"kind\":\"android-webview\",\"model\":" + quote(model)
        + ",\"device\":" + quote(Build.DEVICE)
        + ",\"soc\":" + quote((Build.SOC_MANUFACTURER + " " + Build.SOC_MODEL).trim())
        + ",\"hardware\":" + quote(Build.HARDWARE)
        + ",\"android\":" + quote(Build.VERSION.RELEASE)
        + ",\"sdk\":" + Build.VERSION.SDK_INT
        + ",\"webview\":" + quote(wv == null ? "" : wv.packageName + " " + wv.versionName) + "}";

    File dir = getExternalFilesDir(null);
    results = new File(dir == null ? getFilesDir() : dir, "device-results.jsonl");
    results.delete();

    WebView.setWebContentsDebuggingEnabled(true);
    web = new WebView(this);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    web.addJavascriptInterface(new Report(), "AndroidReport");
    web.addJavascriptInterface(new Caps(), "AndroidCaps"); // the encoder-caps probe (apps/bench/src/caps.ts)
    web.setWebChromeClient(new WebChromeClient() {
      @Override
      public boolean onConsoleMessage(ConsoleMessage m) {
        Log.i(TAG, "console: " + m.message());
        return true;
      }
    });
    web.setWebViewClient(new WebViewClient() {
      @Override
      public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri u = request.getUrl();
        if (!"localhost".equals(u.getHost()) || !"https".equals(u.getScheme())) return null;
        String path = u.getPath() == null || u.getPath().equals("/") ? "index.html" : u.getPath().substring(1);
        try {
          InputStream in = getAssets().open("www/" + path);
          String ext = path.contains(".") ? path.substring(path.lastIndexOf('.') + 1).toLowerCase() : "";
          String type = TYPES.containsKey(ext) ? TYPES.get(ext) : "application/octet-stream";
          Map<String, String> headers = new HashMap<>();
          headers.put("Cache-Control", "no-store");
          headers.put("Access-Control-Allow-Origin", "*");
          return new WebResourceResponse(type, type.startsWith("text/") || ext.equals("json") ? "utf-8" : null, 200, "OK", headers, in);
        } catch (Exception e) {
          return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<String, String>(), null);
        }
      }
    });
    setContentView(web);
    if (testLoop) readStories();
    if (stories.isEmpty()) load(label, query);
    else loadStory();
  }

  private void load(String label, String query) {
    String url = "https://localhost/index.html?auto=1&label=" + Uri.encode(label) + (query == null || query.isEmpty() ? "" : "&" + query);
    Log.i(TAG, "loading " + url);
    web.loadUrl(url);
  }

  private void loadStory() {
    String[] s = stories.get(story);
    main.postDelayed(next, STORY_LIMIT_MS);
    load(label + "~" + s[0], s[1] + "&preview=4&limit=120");
  }

  private void readStories() {
    try (BufferedReader in = new BufferedReader(new InputStreamReader(getAssets().open("stories.txt"), StandardCharsets.UTF_8))) {
      for (String line; (line = in.readLine()) != null; ) {
        String[] parts = line.trim().split("\\s+", 2);
        if (parts.length == 2 && !parts[0].startsWith("#")) stories.add(parts);
      }
    } catch (Exception e) {
      Log.e(TAG, "no story list: running the default story", e);
    }
  }

  private static String quote(String s) {
    return "\"" + (s == null ? "" : s.replace("\\", "\\\\").replace("\"", "\\\"")) + "\"";
  }

  /** Resident memory of this app's processes can't be read from outside on a real phone, so the app adds its own. */
  private long pssKb() {
    Debug.MemoryInfo info = new Debug.MemoryInfo();
    Debug.getMemoryInfo(info);
    return info.getTotalPss();
  }

  final class Report {
    @JavascriptInterface
    public void post(final String body) {
      // Every message gets the device it came from and the app's memory at that moment.
      final String line = "{\"shell\":" + shell + ",\"appPssMB\":" + (pssKb() / 1024) + "," + body.substring(1);
      final boolean done = body.startsWith("{\"id\":\"done\"");
      // A story that was timed out can still finish late: only the running one's "done" moves on.
      final boolean current = stories.isEmpty() || body.contains("\"label\":\"" + label + "~" + stories.get(story)[0] + "\"");
      sender.execute(new Runnable() {
        @Override
        public void run() {
          try (FileOutputStream out = new FileOutputStream(results, true)) {
            out.write((line + "\n").getBytes(StandardCharsets.UTF_8));
          } catch (Exception e) {
            Log.e(TAG, "could not write a result", e);
          }
          if (!body.startsWith("{\"id\":\"frame\"")) Log.i(TAG, "report: " + (line.length() > 900 ? line.substring(0, 900) : line));
          if (server != null) {
            try {
              HttpURLConnection c = (HttpURLConnection) new URL(server + "/report").openConnection();
              c.setRequestMethod("POST");
              c.setDoOutput(true);
              c.setConnectTimeout(5000);
              c.setReadTimeout(15000);
              try (OutputStream o = c.getOutputStream()) {
                o.write(line.getBytes(StandardCharsets.UTF_8));
              }
              c.getResponseCode();
              c.disconnect();
            } catch (Exception e) {
              Log.e(TAG, "could not reach the server", e);
            }
          }
          if (done && testLoop && current) main.post(next);
        }
      });
    }
  }
}
