// The iOS and Android apps: the same static build as the website (apps/web/dist), served from
// capacitor://localhost on iOS and https://localhost on Android. docs/plans/2026-12-app-stack-and-payments.md §1.
//
// Two environment switches, for CI only (lab/matrix/ci/capacitor-*.sh):
//   ENDOU_WEB_DIR=../bench/dist   bundle another static build instead (the engine bench)
//   ENDOU_CAP_TEST=1              let the web view and native HTTP reach the test servers over plain http
//                                 (Android blocks cleartext otherwise). Never set for a release build.

/** @type {import('@capacitor/cli').CapacitorConfig} */
const config = {
  appId: 'app.endou',
  appName: 'endou',
  webDir: process.env.ENDOU_WEB_DIR ?? '../web/dist',
  server: process.env.ENDOU_CAP_TEST ? { cleartext: true } : {},
  ios: { contentInset: 'never' },
  android: { webContentsDebuggingEnabled: !!process.env.ENDOU_CAP_TEST },
  // iOS 26+ only (the Xcode target's deployment target); `.iOS(.v26)` in Package.swift needs tools 6.2 (Xcode 26).
  experimental: { ios: { spm: { swiftToolsVersion: '6.2' } } },
};

export default config;
