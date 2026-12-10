import SwiftUI
import WebKit

// Minimal stand-in for the Capacitor shell: one WKWebView, the page either over http://localhost
// or from files bundled in the app under capacitor://localhost (how Capacitor serves its web build).
@main struct LabApp: App {
  var body: some Scene { WindowGroup { WebView().ignoresSafeArea() } }
}

struct WebView: UIViewRepresentable {
  func makeUIView(context: Context) -> WKWebView {
    let scheme = ProcessInfo.processInfo.arguments.contains("scheme")
    let cfg = WKWebViewConfiguration()
    cfg.allowsInlineMediaPlayback = true
    cfg.mediaTypesRequiringUserActionForPlayback = []
    cfg.userContentController.add(Reporter(shell: scheme ? "wkwebview-capacitor-scheme" : "wkwebview-http"), name: "report")
    if scheme {
      cfg.setURLSchemeHandler(Files(root: Bundle.main.bundleURL.appendingPathComponent("www")), forURLScheme: "capacitor")
    }
    let web = WKWebView(frame: .zero, configuration: cfg)
    web.isInspectable = true
    // "query=auto=1&label=ios-shell" as a launch argument runs the engine bench (apps/bench) instead of the lab.
    let query = ProcessInfo.processInfo.arguments.first { $0.hasPrefix("query=") }.map { "?" + $0.dropFirst(6) } ?? ""
    let base = scheme ? "capacitor://localhost/index.html" : "http://localhost:8799/index.html"
    let url = URL(string: base + query + (query.isEmpty ? "#auto" : ""))!
    web.load(URLRequest(url: url))
    return web
  }
  func updateUIView(_ v: WKWebView, context: Context) {}
}

final class Reporter: NSObject, WKScriptMessageHandler {
  let shell: String
  init(shell: String) { self.shell = shell }
  func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
    guard let s = m.body as? String,
          var obj = (try? JSONSerialization.jsonObject(with: Data(s.utf8))) as? [String: Any] else { return }
    obj["shell"] = shell
    var req = URLRequest(url: URL(string: "http://localhost:8799/report")!)
    req.httpMethod = "POST"
    req.httpBody = try? JSONSerialization.data(withJSONObject: obj)
    URLSession.shared.dataTask(with: req).resume()
  }
}

final class Files: NSObject, WKURLSchemeHandler {
  let root: URL
  init(root: URL) { self.root = root }
  static let types = ["html": "text/html", "js": "text/javascript", "mjs": "text/javascript", "wasm": "application/wasm",
                      "ttf": "font/ttf", "woff2": "font/woff2", "png": "image/png", "json": "application/json", "css": "text/css", "txt": "text/plain"]
  func webView(_ w: WKWebView, start task: WKURLSchemeTask) {
    guard let url = task.request.url else { return }
    let path = url.path.isEmpty || url.path == "/" ? "index.html" : String(url.path.dropFirst())
    let file = root.appendingPathComponent(path)
    guard let data = try? Data(contentsOf: file) else {
      task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: [:])!)
      task.didFinish()
      return
    }
    let mime = Files.types[file.pathExtension.lowercased()] ?? "application/octet-stream"
    task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                                    headerFields: ["Content-Type": mime, "Content-Length": String(data.count)])!)
    task.didReceive(data)
    task.didFinish()
  }
  func webView(_ w: WKWebView, stop task: WKURLSchemeTask) {}
}
