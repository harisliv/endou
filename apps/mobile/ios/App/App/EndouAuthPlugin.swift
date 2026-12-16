import AuthenticationServices
import Capacitor
import Security
import UIKit

/// The native half of sign-in (apps/web/src/lib/native/plugin.ts): the system sign-in sheet and the Keychain.
/// The OAuth logic (PKCE, token exchange, refresh) stays in TypeScript, shared with Android.
@objc(EndouAuthPlugin)
public class EndouAuthPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "EndouAuthPlugin"
    public let jsName = "EndouAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "openAuthSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getSecret", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setSecret", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "removeSecret", returnType: CAPPluginReturnPromise),
    ]

    private var session: ASWebAuthenticationSession?

    /// Opens `url` in ASWebAuthenticationSession and resolves with the URL it was sent back to: a custom
    /// scheme (endou://…) or, with httpsHost/httpsPath, a universal link (needs the Associated Domains entitlement).
    @objc func openAuthSession(_ call: CAPPluginCall) {
        guard let url = call.getString("url").flatMap(URL.init(string:)) else { return call.reject("A url is required") }
        let callback: ASWebAuthenticationSession.Callback
        if let host = call.getString("httpsHost"), let path = call.getString("httpsPath") {
            callback = .https(host: host, path: path)
        } else if let scheme = call.getString("callbackScheme") {
            callback = .customScheme(scheme)
        } else {
            return call.reject("A callbackScheme or httpsHost and httpsPath are required")
        }
        let ephemeral = call.getBool("ephemeral") ?? true
        DispatchQueue.main.async { [weak self] in
            guard let self else { return call.reject("The app is closing", "FAILED") }
            let session = ASWebAuthenticationSession(url: url, callback: callback) { [weak self] result, error in
                self?.session = nil
                if let result {
                    call.resolve(["url": result.absoluteString])
                } else if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin {
                    call.reject("The sign-in sheet was closed", "CANCELLED")
                } else {
                    call.reject(error?.localizedDescription ?? "The sign-in sheet failed", "FAILED", error)
                }
            }
            session.presentationContextProvider = self
            // No cookies shared with Safari, and so no "wants to use … to sign in" alert first.
            session.prefersEphemeralWebBrowserSession = ephemeral
            self.session = session
            if !session.start() {
                self.session = nil
                call.reject("The sign-in sheet could not open", "FAILED")
            }
        }
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        if let window = bridge?.webView?.window { return window }
        // Before the web view has a window (not seen in practice): the app's one scene.
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first!
        return ASPresentationAnchor(windowScene: scene)
    }

    // MARK: Keychain: this device only, readable after the first unlock, never in backups.

    private func item(_ key: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "app.endou.auth",
         kSecAttrAccount as String: key]
    }

    @objc func getSecret(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else { return call.reject("A key is required") }
        var query = item(key)
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &out)
        if status == errSecItemNotFound { return call.resolve(["value": NSNull()]) }
        guard status == errSecSuccess, let data = out as? Data, let value = String(data: data, encoding: .utf8) else {
            return call.reject("Keychain read failed (\(status))")
        }
        call.resolve(["value": value])
    }

    @objc func setSecret(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), let value = call.getString("value") else {
            return call.reject("A key and a value are required")
        }
        SecItemDelete(item(key) as CFDictionary)
        var add = item(key)
        add[kSecValueData as String] = Data(value.utf8)
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let status = SecItemAdd(add as CFDictionary, nil)
        status == errSecSuccess ? call.resolve() : call.reject("Keychain write failed (\(status))")
    }

    @objc func removeSecret(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else { return call.reject("A key is required") }
        let status = SecItemDelete(item(key) as CFDictionary)
        status == errSecSuccess || status == errSecItemNotFound ? call.resolve() : call.reject("Keychain delete failed (\(status))")
    }
}

/// Capacitor's view controller with our plugin registered (plugins in the app target aren't found by `cap sync`).
class EndouBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(EndouAuthPlugin())
        #if DEBUG
        // CI opens Debug builds on a link without the "Open in endou?" alert that `simctl openurl` raises:
        //   SIMCTL_CHILD_ENDOU_LINK='endou://<domain>/?demo' xcrun simctl launch <device> app.endou
        if let link = ProcessInfo.processInfo.environment["ENDOU_LINK"], let url = URL(string: link) {
            SceneDelegateProxy.shared.handle(openURL: url)
        }
        #endif
    }
}
