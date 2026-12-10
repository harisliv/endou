# iOS test shell for the lab

A bare SwiftUI app with one `WKWebView`, standing in for the Capacitor shell. It runs the lab's
tests with `#auto` and posts each result to `server.py`, so a simulator run needs no taps.
Results so far: `docs/plans/2026-11-video-engine.md` §5.

Modes (launch argument):
- none: loads `http://localhost:8799/index.html#auto` from `server.py`.
- `scheme`: loads `capacitor://localhost/index.html#auto` from the lab files bundled in the app,
  served by a `WKURLSchemeHandler` the way Capacitor serves its web build.

Run (from the repo root; `$UDID` from `xcrun simctl list devices`; build output goes to a temp dir):

```sh
OUT=$(mktemp -d); APP=$OUT/Lab.app; mkdir -p $APP/www
cp lab/ios-shell/Info.plist $APP/
xcrun -sdk iphonesimulator swiftc -parse-as-library -target arm64-apple-ios18.0-simulator -O lab/ios-shell/main.swift -o $APP/Lab
cp -R lab/index.html lab/shared lab/tests lab/vendor lab/assets $APP/www/
codesign -s - --force $APP
python3 lab/ios-shell/server.py lab $OUT/results.jsonl &   # also serves the lab for Safari and the http mode
xcrun simctl boot $UDID; open -a Simulator
xcrun simctl install $UDID $APP
xcrun simctl launch $UDID app.endou.enginelab            # http mode
xcrun simctl launch $UDID app.endou.enginelab scheme     # capacitor:// mode
xcrun simctl openurl $UDID "http://localhost:8799/index.html#auto"   # Safari
python3 lab/ios-shell/summarize.py $OUT/results.jsonl    # after the 'done' line arrives
```

A full run takes a few minutes per mode. Stop the server and shut the simulator down afterwards.
