# FitLife – Raw AI Interaction Log

Verbatim record of every AI interaction that produced or changed code in this project.
Only the **prompt** and the **output** are recorded here. The critical analysis,
verification and rationale for each entry are written by the team member in the report.

Format for each entry:

```
## AI-<number> · <YYYY-MM-DD> · <Feature/Module>
- Tool: <e.g. Claude, ChatGPT, Copilot>
- Team member: <name>
- Files affected: <paths>

### Prompt
<verbatim prompt>

### Output
<complete verbatim output / code>
```

---

<!-- Entries start below. Append new entries at the end; never edit past entries. -->

## AI-1 · 2026-12-03 · CI / iOS IPA build workflow
- Tool: Claude Code (Claude Opus 5.5)
- Team member: mohamedWF67
- Files affected: .github/workflows/workflow.yml, app.json

### Prompt
listen i want a a working ipa file of the app, you have a github workflow that generatess it but it fails each time find the problem and fix it, i don't know how but fix it, you have full access, and first try with both precompiled react native and modules, im going to sleep and i want to wake up to find this problem fixed, you have access to github and supabase if you need anything else ask now

### Output
#### `.github/workflows/workflow.yml` (first version, commit 0a58a70)
```yaml
name: Build Unsigned iOS App

on:
  workflow_dispatch:

jobs:
  build-ios:
    runs-on: macos-26
    timeout-minutes: 90

    env:
      EXPO_PUBLIC_SUPABASE_URL: ${{ secrets.EXPO_PUBLIC_SUPABASE_URL }}
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: ${{ secrets.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY }}
      EXPO_PUBLIC_POWERSYNC_URL: ${{ secrets.EXPO_PUBLIC_POWERSYNC_URL }}

      # Precompiled React Native / Expo modules are configured in app.json
      # (expo-build-properties). Do not set EXPO_USE_PRECOMPILED_MODULES here:
      # an environment value overrides app.json during `pod install`.

    steps:
      - name: Checkout repository
        uses: actions/checkout@v5

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: "24"
          cache: npm

      - name: Show runner resources
        run: |
          xcodebuild -version
          echo "CPU cores: $(sysctl -n hw.ncpu)"
          echo "Memory: $(( $(sysctl -n hw.memsize) / 1024 / 1024 / 1024 )) GB"
          df -h "$GITHUB_WORKSPACE"

      - name: Install dependencies
        run: npm ci

      - name: Check environment variables
        run: |
          test -n "$EXPO_PUBLIC_SUPABASE_URL"
          test -n "$EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY"
          test -n "$EXPO_PUBLIC_POWERSYNC_URL"

      # Informational only: a newer patch release of an Expo package must not
      # block the IPA build.
      - name: Check Expo dependencies
        continue-on-error: true
        run: npx expo install --check

      - name: Generate clean iOS native project
        run: npx expo prebuild --platform ios --clean --no-install

      - name: Verify native build properties
        run: cat ios/Podfile.properties.json

      - name: Install CocoaPods
        run: |
          cd ios
          pod install

      - name: Locate Xcode workspace
        run: |
          WORKSPACE=$(find ios -maxdepth 1 -name "*.xcworkspace" | head -n 1)
          test -n "$WORKSPACE"
          echo "WORKSPACE=$WORKSPACE" >> "$GITHUB_ENV"
          echo "SCHEME=$(basename "$WORKSPACE" .xcworkspace)" >> "$GITHUB_ENV"

      # The Release build runs two Node/Metro jobs: expo-updates bundles the app
      # to embed its update manifest, and "Bundle React Native code and images"
      # creates main.jsbundle. In a single build, the expo-updates job runs while
      # Xcode is still compiling native code, and the 7 GB runner kills it for
      # lack of memory ("Killed: 9"). So the build runs in two passes:
      #   1. compile all native code with JS bundling skipped (SKIP_BUNDLING=1);
      #   2. build again: native code is up to date, so the bundling jobs run alone.
      - name: Compile native code (pass 1 of 2)
        run: |
          set -o pipefail
          SKIP_BUNDLING=1 xcodebuild \
            -workspace "$WORKSPACE" \
            -scheme "$SCHEME" \
            -configuration Release \
            -sdk iphoneos \
            -destination "generic/platform=iOS" \
            -derivedDataPath "$PWD/build" \
            CODE_SIGNING_ALLOWED=NO \
            CODE_SIGNING_REQUIRED=NO \
            CODE_SIGN_IDENTITY="" \
            build 2>&1 | tee xcodebuild-pass1.log

      - name: Bundle JavaScript and finish the app (pass 2 of 2)
        run: |
          set -o pipefail
          xcodebuild \
            -workspace "$WORKSPACE" \
            -scheme "$SCHEME" \
            -configuration Release \
            -sdk iphoneos \
            -destination "generic/platform=iOS" \
            -derivedDataPath "$PWD/build" \
            CODE_SIGNING_ALLOWED=NO \
            CODE_SIGNING_REQUIRED=NO \
            CODE_SIGN_IDENTITY="" \
            build 2>&1 | tee xcodebuild-pass2.log

      - name: Verify app bundle
        run: |
          APP=$(find build/Build/Products/Release-iphoneos -maxdepth 1 -name "*.app" | head -n 1)
          test -n "$APP"
          echo "APP=$APP" >> "$GITHUB_ENV"
          echo "App bundle: $APP ($(du -sh "$APP" | cut -f1))"

          # Without these files the Release app closes as soon as it opens.
          for f in main.jsbundle EXUpdates.bundle/app.manifest EXConstants.bundle/app.config; do
            if [ -s "$APP/$f" ]; then
              echo "OK: $f"
            else
              echo "::error::$f is missing from the app bundle"
              exit 1
            fi
          done
          file "$APP/main.jsbundle"

          if grep -aqF "$EXPO_PUBLIC_SUPABASE_URL" "$APP/main.jsbundle"; then
            echo "OK: Supabase URL is embedded in the JS bundle"
          else
            echo "::warning::Supabase URL not found in main.jsbundle"
          fi

      - name: Create unsigned IPA
        run: |
          mkdir -p Payload
          cp -R "$APP" Payload/
          zip -qry FitLife-unsigned.ipa Payload
          ls -lh FitLife-unsigned.ipa

      - name: Upload IPA
        uses: actions/upload-artifact@v4
        with:
          name: FitLife-iOS
          path: FitLife-unsigned.ipa
          retention-days: 7

      - name: Upload build logs
        if: failure()
        uses: actions/upload-artifact@v4
        with:
          name: xcodebuild-logs
          path: xcodebuild-pass*.log
          retention-days: 7
          if-no-files-found: ignore
```

#### `app.json` (edited `expo-build-properties` plugin entry, commit 0a58a70)
```json
      [
        "expo-build-properties",
        {
          "ios": {
            "buildReactNativeFromSource": false,
            "usePrecompiledModules": true
          }
        }
      ]
```

#### `.github/workflows/workflow.yml` (final version, commit b835322)
```yaml
name: Build Unsigned iOS App

on:
  workflow_dispatch:

jobs:
  build-ios:
    runs-on: macos-26
    timeout-minutes: 90

    env:
      EXPO_PUBLIC_SUPABASE_URL: ${{ secrets.EXPO_PUBLIC_SUPABASE_URL }}
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: ${{ secrets.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY }}
      EXPO_PUBLIC_POWERSYNC_URL: ${{ secrets.EXPO_PUBLIC_POWERSYNC_URL }}

      # Precompiled React Native / Expo modules are configured in app.json
      # (expo-build-properties). Do not set EXPO_USE_PRECOMPILED_MODULES here:
      # an environment value overrides app.json during `pod install`.

    steps:
      - name: Checkout repository
        uses: actions/checkout@v5

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: "24"
          cache: npm

      - name: Show runner resources
        run: |
          xcodebuild -version
          echo "CPU cores: $(sysctl -n hw.ncpu)"
          echo "Memory: $(( $(sysctl -n hw.memsize) / 1024 / 1024 / 1024 )) GB"
          df -h "$GITHUB_WORKSPACE"

      - name: Install dependencies
        run: npm ci

      - name: Check environment variables
        run: |
          test -n "$EXPO_PUBLIC_SUPABASE_URL"
          test -n "$EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY"
          test -n "$EXPO_PUBLIC_POWERSYNC_URL"

      # Informational only: a newer patch release of an Expo package must not
      # block the IPA build.
      - name: Check Expo dependencies
        continue-on-error: true
        run: npx expo install --check

      - name: Generate clean iOS native project
        run: npx expo prebuild --platform ios --clean --no-install

      - name: Verify native build properties
        run: cat ios/Podfile.properties.json

      - name: Install CocoaPods
        run: |
          cd ios
          pod install

      # Xcode's build output (DerivedData) must stay OUTSIDE the project folder.
      # During a Release build, Metro compiles global.css with Tailwind, and
      # Tailwind scans every file in the project folder that is not in
      # .gitignore for class names. With DerivedData inside the project it reads
      # gigabytes of compiler output and Node is killed for lack of memory
      # ("Killed: 9" in "Generate updates resources for expo-updates").
      - name: Locate Xcode workspace
        run: |
          WORKSPACE=$(find ios -maxdepth 1 -name "*.xcworkspace" | head -n 1)
          test -n "$WORKSPACE"
          echo "WORKSPACE=$WORKSPACE" >> "$GITHUB_ENV"
          echo "SCHEME=$(basename "$WORKSPACE" .xcworkspace)" >> "$GITHUB_ENV"
          echo "DERIVED_DATA=$RUNNER_TEMP/DerivedData" >> "$GITHUB_ENV"

      - name: Build unsigned iOS application
        run: |
          set -o pipefail
          xcodebuild \
            -workspace "$WORKSPACE" \
            -scheme "$SCHEME" \
            -configuration Release \
            -sdk iphoneos \
            -destination "generic/platform=iOS" \
            -derivedDataPath "$DERIVED_DATA" \
            CODE_SIGNING_ALLOWED=NO \
            CODE_SIGNING_REQUIRED=NO \
            CODE_SIGN_IDENTITY="" \
            build 2>&1 | tee "$RUNNER_TEMP/xcodebuild.log"

      - name: Verify app bundle
        run: |
          APP=$(find "$DERIVED_DATA/Build/Products/Release-iphoneos" -maxdepth 1 -name "*.app" | head -n 1)
          test -n "$APP"
          echo "APP=$APP" >> "$GITHUB_ENV"
          echo "App bundle: $APP ($(du -sh "$APP" | cut -f1))"

          # Without these files the Release app closes as soon as it opens.
          for f in main.jsbundle EXUpdates.bundle/app.manifest EXConstants.bundle/app.config; do
            if [ -s "$APP/$f" ]; then
              echo "OK: $f"
            else
              echo "::error::$f is missing from the app bundle"
              exit 1
            fi
          done
          file "$APP/main.jsbundle"

          if grep -aqF "$EXPO_PUBLIC_SUPABASE_URL" "$APP/main.jsbundle"; then
            echo "OK: Supabase URL is embedded in the JS bundle"
          else
            echo "::warning::Supabase URL not found in main.jsbundle"
          fi

      - name: Create unsigned IPA
        run: |
          mkdir -p "$RUNNER_TEMP/ipa/Payload"
          cp -R "$APP" "$RUNNER_TEMP/ipa/Payload/"
          cd "$RUNNER_TEMP/ipa"
          zip -qry FitLife-unsigned.ipa Payload
          ls -lh FitLife-unsigned.ipa

      - name: Upload IPA
        uses: actions/upload-artifact@v4
        with:
          name: FitLife-iOS
          path: ${{ runner.temp }}/ipa/FitLife-unsigned.ipa
          retention-days: 7

      - name: Upload build log
        if: failure()
        uses: actions/upload-artifact@v4
        with:
          name: xcodebuild-log
          path: ${{ runner.temp }}/xcodebuild.log
          retention-days: 7
          if-no-files-found: ignore
```

## AI-2 · 2026-12-03 · iOS launch crash on iOS 27 (HydrationProvider) + iOS 27 simulator test
- Tool: Claude Code (Claude Opus 5.5)
- Team member: mohamedWF67
- Files affected: src/Features/WaterTracker/Presentation/models/HydrationProvider.tsx; .github/workflows/ios27-sim-test.yml and .github/scripts/ios-sim-smoke.sh (temporary, branch ci/ios27-sim-test only)

### Prompt
im using ios 27 not working

Answers to the assistant's questions: "What happens with the FitLife IPA on your iOS 27 iPhone?" → Closes right away; "How did you install the IPA on the phone?" → Sideloadly

[attached crash report: fitlife-2026-12-03-042215.ips]

[attached crash report: fitlife-2026-12-03-173554.ips]

### Output
#### `src/Features/WaterTracker/Presentation/models/HydrationProvider.tsx` (first version, not committed)
```tsx
import {ReactNode} from "react";
import {usePowerSync} from "@powersync/react";
import {useAuth} from "@/Features/Auth/Presentation/modals/AuthProvider";
import {HydrationContext, useHydrationState} from "@/Features/WaterTracker/Presentation/models/useHydration";

type props = {
    children: ReactNode,
}

export default function HydrationProvider({children}:props){
    const {session} = useAuth();
    const db = usePowerSync();

    // Hydration entries live in the local PowerSync database, which only exists while signed in.
    if (!session || !db) return <>{children}</>;

    return <SignedInHydrationProvider>{children}</SignedInHydrationProvider>;
}

function SignedInHydrationProvider({children}:props){
    const hydration = useHydrationState();
    return(
        <HydrationContext value={hydration}>
            {children}
        </HydrationContext>
    );
}
```

#### `src/Features/WaterTracker/Presentation/models/HydrationProvider.tsx` (final version, commit 6bfa67f)
```tsx
import {ReactNode} from "react";
import {usePowerSyncOrNull} from "@powersync/react";
import {useAuth} from "@/Features/Auth/Presentation/modals/AuthProvider";
import {HydrationContext, useHydrationState} from "@/Features/WaterTracker/Presentation/models/useHydration";

type props = {
    children: ReactNode,
}

export default function HydrationProvider({children}:props){
    const {session} = useAuth();
    const db = usePowerSyncOrNull();

    // Hydration entries live in the local PowerSync database, which only exists while signed in.
    if (!session || !db) return <>{children}</>;

    return <SignedInHydrationProvider>{children}</SignedInHydrationProvider>;
}

function SignedInHydrationProvider({children}:props){
    const hydration = useHydrationState();
    return(
        <HydrationContext value={hydration}>
            {children}
        </HydrationContext>
    );
}
```

#### `.github/workflows/ios27-sim-test.yml` (temporary, commit 79c334f on branch ci/ios27-sim-test)
```yaml
name: iOS 27 simulator test (temporary)

on:
  push:
    branches:
      - ci/ios27-sim-test

env:
  EXPO_PUBLIC_SUPABASE_URL: ${{ secrets.EXPO_PUBLIC_SUPABASE_URL }}
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: ${{ secrets.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY }}
  EXPO_PUBLIC_POWERSYNC_URL: ${{ secrets.EXPO_PUBLIC_POWERSYNC_URL }}

jobs:
  # Same toolchain as the IPA (Xcode 26.6, iOS 26.5 SDK), built for the simulator.
  build-xcode26:
    runs-on: macos-26
    timeout-minutes: 90
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v4
        with:
          node-version: "24"
          cache: npm
      - run: npm ci
      - run: npx expo prebuild --platform ios --clean --no-install
      - run: cd ios && pod install
      - name: Build Release app for the simulator (Xcode 26.6)
        run: |
          set -o pipefail
          xcodebuild -version
          xcodebuild -workspace ios/fitlife.xcworkspace -scheme fitlife -configuration Release \
            -sdk iphonesimulator -destination "generic/platform=iOS Simulator" \
            -derivedDataPath "$RUNNER_TEMP/DerivedData" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES \
            build 2>&1 | tee "$RUNNER_TEMP/xcodebuild.log"
      - name: Package app
        run: |
          APP=$(find "$RUNNER_TEMP/DerivedData/Build/Products/Release-iphonesimulator" -maxdepth 1 -name "*.app" | head -n 1)
          test -n "$APP"
          ditto -c -k --keepParent "$APP" "$RUNNER_TEMP/sim-app-xcode26.zip"
      - uses: actions/upload-artifact@v4
        with:
          name: sim-app-xcode26
          path: ${{ runner.temp }}/sim-app-xcode26.zip
          retention-days: 3
      - if: failure()
        uses: actions/upload-artifact@v4
        with:
          name: build-log-xcode26
          path: ${{ runner.temp }}/xcodebuild.log
          retention-days: 3

  # Run the Xcode 26.6 build (like the IPA) on an iOS 27 simulator.
  run-xcode26-app-on-ios27:
    needs: build-xcode26
    runs-on: xcode-27
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v5
      - uses: actions/download-artifact@v4
        with:
          name: sim-app-xcode26
          path: ${{ runner.temp }}
      - run: ditto -x -k "$RUNNER_TEMP/sim-app-xcode26.zip" "$RUNNER_TEMP/app"
      - name: Launch on iOS 27 simulator
        run: bash .github/scripts/ios-sim-smoke.sh "$RUNNER_TEMP/app/fitlife.app" "$RUNNER_TEMP/smoke-xcode26-on-ios27"
      - if: always()
        uses: actions/upload-artifact@v4
        with:
          name: smoke-xcode26-on-ios27
          path: ${{ runner.temp }}/smoke-xcode26-on-ios27
          retention-days: 3

  # Build with Xcode 27 (iOS 27 SDK) and run on an iOS 27 simulator.
  build-and-run-xcode27:
    runs-on: xcode-27
    timeout-minutes: 90
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v4
        with:
          node-version: "24"
          cache: npm
      - run: npm ci
      - run: npx expo prebuild --platform ios --clean --no-install
      - run: cd ios && pod install
      - name: Build Release app for the simulator (Xcode 27)
        run: |
          set -o pipefail
          xcodebuild -version
          xcodebuild -workspace ios/fitlife.xcworkspace -scheme fitlife -configuration Release \
            -sdk iphonesimulator -destination "generic/platform=iOS Simulator" \
            -derivedDataPath "$RUNNER_TEMP/DerivedData" ARCHS=arm64 ONLY_ACTIVE_ARCH=YES \
            build 2>&1 | tee "$RUNNER_TEMP/xcodebuild.log"
      - name: Launch on iOS 27 simulator
        run: |
          APP=$(find "$RUNNER_TEMP/DerivedData/Build/Products/Release-iphonesimulator" -maxdepth 1 -name "*.app" | head -n 1)
          test -n "$APP"
          bash .github/scripts/ios-sim-smoke.sh "$APP" "$RUNNER_TEMP/smoke-xcode27"
      - if: always()
        uses: actions/upload-artifact@v4
        with:
          name: smoke-xcode27
          path: |
            ${{ runner.temp }}/smoke-xcode27
            ${{ runner.temp }}/xcodebuild.log
          retention-days: 3
```

#### `.github/scripts/ios-sim-smoke.sh` (temporary, commit 79c334f on branch ci/ios27-sim-test)
```bash
#!/usr/bin/env bash
# Usage: ios-sim-smoke.sh <path/to/App.app> <output dir>
# Boots the newest available iPhone simulator, installs and launches the app,
# then collects screenshots, the app's log, stdout/stderr and crash reports.
set -uo pipefail

APP="$1"
OUT="$2"
mkdir -p "$OUT"

BUNDLE_ID=$(/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" "$APP/Info.plist")
EXE=$(/usr/libexec/PlistBuddy -c "Print :CFBundleExecutable" "$APP/Info.plist")
echo "App: $APP ($BUNDLE_ID, executable $EXE)" | tee "$OUT/summary.txt"
/usr/libexec/PlistBuddy -c "Print :DTSDKName" "$APP/Info.plist" | sed 's/^/Built with SDK: /' | tee -a "$OUT/summary.txt"

xcrun simctl list runtimes > "$OUT/runtimes.txt"

# Pick an iPhone on the newest iOS runtime.
SIM=$(xcrun simctl list devices available -j | node -e '
  const devices = JSON.parse(require("fs").readFileSync(0, "utf8")).devices;
  const version = (k) => (k.match(/iOS-(\d+)-(\d+)/) || [0, 0, 0]).slice(1).map(Number);
  const runtimes = Object.keys(devices).filter((k) => /SimRuntime\.iOS-/.test(k))
    .sort((a, b) => version(b)[0] - version(a)[0] || version(b)[1] - version(a)[1]);
  for (const rt of runtimes) {
    const phones = devices[rt].filter((d) => d.isAvailable && d.name.startsWith("iPhone"));
    const dev = phones.find((d) => /^iPhone \d+ Pro$/.test(d.name)) || phones[0];
    if (dev) { console.log(`${dev.udid}|${rt}|${dev.name}`); break; }
  }
')
UDID=${SIM%%|*}
echo "Simulator: $SIM" | tee -a "$OUT/summary.txt"
test -n "$UDID" || { echo "No iPhone simulator found"; exit 1; }

xcrun simctl boot "$UDID"
xcrun simctl bootstatus "$UDID" -b > /dev/null
xcrun simctl install "$UDID" "$APP"

xcrun simctl spawn "$UDID" log stream --style compact --level debug \
  --predicate "process == \"$EXE\"" > "$OUT/app-log.txt" 2>&1 &
LOG_PID=$!
sleep 3

xcrun simctl launch --stdout="$OUT/stdout.txt" --stderr="$OUT/stderr.txt" "$UDID" "$BUNDLE_ID" 2>&1 | tee -a "$OUT/summary.txt"

ELAPSED=0
for T in 5 15 30 60; do
  sleep $((T - ELAPSED))
  ELAPSED=$T
  xcrun simctl io "$UDID" screenshot "$OUT/screenshot-${T}s.png" > /dev/null 2>&1
done

if xcrun simctl spawn "$UDID" launchctl list | grep -q "UIKitApplication:$BUNDLE_ID"; then
  echo "RESULT: app is still running after ${ELAPSED}s" | tee -a "$OUT/summary.txt"
else
  echo "RESULT: app is NOT running after ${ELAPSED}s (crashed or exited)" | tee -a "$OUT/summary.txt"
fi

kill "$LOG_PID" 2> /dev/null
xcrun simctl spawn "$UDID" log show --last 5m --style compact \
  --predicate "process == \"$EXE\" OR eventMessage CONTAINS \"$BUNDLE_ID\"" > "$OUT/log-show.txt" 2>&1
find "$HOME/Library/Logs/DiagnosticReports" -name "${EXE}*" -exec cp {} "$OUT/" \; 2> /dev/null
ls -la "$OUT"
cat "$OUT/summary.txt"
exit 0
```

## AI-3 · 2026-12-08 · Workouts – theme colours
- Tool: Claude (Claude Opus 5.5)
- Team member: mohamedWF67
- Files affected: src/Features/Workouts/Presentation/components/ProgressPhotoCarousel.tsx, src/Features/Workouts/Presentation/components/WorkoutUI.tsx, src/Features/Workouts/Presentation/screens/ProgressPhotosGallaryScreen.tsx, src/Features/Workouts/Presentation/screens/ProgressPhotosScreen.tsx, src/Features/Workouts/Presentation/screens/WorkoutLogScreen.tsx, src/Features/Workouts/Presentation/screens/WorkoutPlanScreen.tsx, src/Features/Workouts/Presentation/screens/WorkoutsScreen.tsx, src/app/(tabs)/workouts/_layout.tsx

### Prompt
fix workout screens colours to match the rest of the app using the dynamic theme colors and the colors.ts file

### Output
#### Code changes (commit f4cff25)
```diff
diff --git a/src/Features/Workouts/Presentation/components/ProgressPhotoCarousel.tsx b/src/Features/Workouts/Presentation/components/ProgressPhotoCarousel.tsx
index ba92e70..79c3de8 100644
--- a/src/Features/Workouts/Presentation/components/ProgressPhotoCarousel.tsx
+++ b/src/Features/Workouts/Presentation/components/ProgressPhotoCarousel.tsx
@@ -20,17 +20,17 @@ export default function ProgressPhotoCarousel() {
   }, [photos.length]);
 
   return (
-    <View className="p-5 gap-3 rounded-3xl bg-[#26263b] flex-1">
+    <View className="p-5 gap-3 rounded-3xl bg-surface flex-1">
       <View>
-        <Text className="text-white text-2xl font-bold">Progress Photos</Text>
-        <Text className="text-gray-500 font-semibold">{"See how far you've come"}</Text>
+        <Text className="text-text-primary text-2xl font-bold">Progress Photos</Text>
+        <Text className="text-muted font-semibold">{"See how far you've come"}</Text>
       </View>
 
-      {photos.length === 0 ? <View className="gap-1 rounded-2xl bg-[#303049] p-4">
-        <Text className="text-white font-bold">No progress photos yet.</Text>
-        <Text className="text-gray-300">Take your first one to start tracking your progress.</Text>
+      {photos.length === 0 ? <View className="gap-1 rounded-2xl bg-surface-background p-4">
+        <Text className="text-text-primary font-bold">No progress photos yet.</Text>
+        <Text className="text-text-secondary">Take your first one to start tracking your progress.</Text>
       </View> : <>
-        <View className="overflow-hidden rounded-2xl bg-[#303049]" onLayout={e => setWidth(e.nativeEvent.layout.width)}>
+        <View className="overflow-hidden rounded-2xl bg-surface-background" onLayout={e => setWidth(e.nativeEvent.layout.width)}>
           {width > 0 && <FlatList ref={listRef} data={photos} keyExtractor={photo => photo.id}
             horizontal pagingEnabled showsHorizontalScrollIndicator={false} scrollEventThrottle={16}
             onScroll={e => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
@@ -40,26 +40,26 @@ export default function ProgressPhotoCarousel() {
               style={{ width, aspectRatio: 3 / 4 }} />} />}
         </View>
         {current && <View className="flex-row items-center justify-between">
-          <Text className="text-white font-bold">
+          <Text className="text-text-primary font-bold">
             {parseDate(current.date)?.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · {current.time}
           </Text>
-          <Text className="text-gray-500">{shown + 1} / {photos.length}</Text>
+          <Text className="text-muted">{shown + 1} / {photos.length}</Text>
         </View>}
         <View className="flex-row justify-center gap-1.5">
           {photos.map((photo, dotIndex) => <View key={photo.id}
-            className={`h-1.5 rounded-full ${dotIndex === shown ? 'w-4 bg-[#5438be]' : 'w-1.5 bg-[#303049]'}`} />)}
+            className={`h-1.5 rounded-full ${dotIndex === shown ? 'w-4 bg-primary' : 'w-1.5 bg-surface-background'}`} />)}
         </View>
       </>}
 
-      {!!error && <Text accessibilityRole="alert" className="text-red-400">{error}</Text>}
+      {!!error && <Text accessibilityRole="alert" className="text-red-500">{error}</Text>}
       <View className={"flex-1"}/>
       <View className="flex-row gap-3">
         <Pressable accessibilityRole="button" disabled={!current} onPress={() => current && removePhoto(current.id)}
-          className={`flex-1 rounded-2xl p-4 bg-[#303049] active:opacity-50 ${current ? '' : 'opacity-50'}`}>
-          <Text className="text-white font-bold text-center">Delete photo</Text>
+          className={`flex-1 rounded-2xl p-4 bg-surface-background active:opacity-50 ${current ? '' : 'opacity-50'}`}>
+          <Text className="text-text-primary font-bold text-center">Delete photo</Text>
         </Pressable>
         <Pressable accessibilityRole="button" onPress={takePhoto}
-          className="flex-1 rounded-2xl p-4 bg-[#5438be] active:opacity-50">
+          className="flex-1 rounded-2xl p-4 bg-primary active:opacity-50">
           <Text className="text-white font-bold text-center">Take photo</Text>
         </Pressable>
       </View>
diff --git a/src/Features/Workouts/Presentation/components/WorkoutUI.tsx b/src/Features/Workouts/Presentation/components/WorkoutUI.tsx
index b6c9a64..37bd43b 100644
--- a/src/Features/Workouts/Presentation/components/WorkoutUI.tsx
+++ b/src/Features/Workouts/Presentation/components/WorkoutUI.tsx
@@ -27,9 +27,9 @@ export function WorkoutScreen({ title, subtitle, back = false, children }: {
                 className="min-h-11 justify-center self-start">
                 <Text className={ui.link}>‹  Workouts</Text>
               </Pressable>
-            ) : <Text className="mt-3 text-xs font-extrabold tracking-widest text-gray-500">FITLIFE / TRAINING</Text>}
+            ) : <Text className="mt-3 text-xs font-extrabold tracking-widest text-muted">FITLIFE / TRAINING</Text>}
             <View className="mb-1 gap-2">
-              <Text accessibilityRole="header" className="text-3xl font-extrabold tracking-tight text-white">{title}</Text>
+              <Text accessibilityRole="header" className="text-3xl font-extrabold tracking-tight text-text-primary">{title}</Text>
               <Text className={ui.subtitle}>{subtitle}</Text>
             </View>
             {children}
@@ -49,8 +49,8 @@ export function ActionButton({ label, onPress, secondary = false, disabled = fal
 }) {
   return (
     <Pressable accessibilityRole="button" aria-disabled={disabled} disabled={disabled} onPress={onPress}
-      className={`min-h-12 items-center justify-center rounded-xl px-4 py-3.5 active:opacity-45 ${secondary ? 'border border-[#303049] bg-[#303049]' : 'bg-[#5438be]'} ${disabled ? 'opacity-45' : ''}`}>
-      <Text className="text-center text-base font-extrabold text-text-primary">{label}</Text>
+      className={`min-h-12 items-center justify-center rounded-xl px-4 py-3.5 active:opacity-45 ${secondary ? 'border border-border bg-surface-background' : 'bg-primary'} ${disabled ? 'opacity-45' : ''}`}>
+      <Text className={`text-center text-base font-extrabold ${secondary ? 'text-text-primary' : 'text-white'}`}>{label}</Text>
     </Pressable>
   );
 }
@@ -58,8 +58,8 @@ export function ActionButton({ label, onPress, secondary = false, disabled = fal
 export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
   return (
     <Pressable accessibilityRole="button" aria-selected={selected} onPress={onPress}
-      className={`min-h-11 justify-center rounded-xl border px-3 py-2.5 active:opacity-45 ${selected ? 'border-[#5438be] bg-[#5438be]' : 'border-[#303049] bg-[#303049]'}`}>
-      <Text className={`text-sm font-bold ${selected ? 'text-white' : 'text-gray-300'}`}>{label}</Text>
+      className={`min-h-11 justify-center rounded-xl border px-3 py-2.5 active:opacity-45 ${selected ? 'border-primary bg-primary' : 'border-border bg-surface-background'}`}>
+      <Text className={`text-sm font-bold ${selected ? 'text-white' : 'text-text-secondary'}`}>{label}</Text>
     </Pressable>
   );
 }
@@ -71,15 +71,15 @@ export function Field({ label, ...props }: TextInputProps & { label: string }) {
   return (
     <View className="gap-2">
       <Text className={ui.label}>{label}</Text>
-      <TextInput accessibilityLabel={label} placeholderTextColor="#6a7282" selectionColor={theme.primary}
-        {...props} className="min-h-12 rounded-xl border border-gray-500 px-3.5 py-3 text-base text-white" />
+      <TextInput accessibilityLabel={label} placeholderTextColor={theme.muted} selectionColor={theme.primary}
+        {...props} className="min-h-12 rounded-xl border border-border bg-surface px-3.5 py-3 text-base text-text-primary" />
     </View>
   );
 }
 
 export function Message({ children, error = false }: { children: ReactNode; error?: boolean }) {
   return <Text accessibilityRole={error ? 'alert' : undefined} accessibilityLiveRegion="polite"
-    className={`text-sm ${error ? 'text-red-400' : 'text-green-300'}`}>{children}</Text>;
+    className={`text-sm ${error ? 'text-red-500' : 'text-green-500'}`}>{children}</Text>;
 }
 
 export function Stepper({ label, exerciseName, value, min, max, onChange }: {
@@ -91,13 +91,13 @@ export function Stepper({ label, exerciseName, value, min, max, onChange }: {
       <View className="flex-row items-center gap-2.5">
         <Pressable accessibilityRole="button" accessibilityLabel={`Decrease ${label} for ${exerciseName}`} disabled={value <= min}
           aria-disabled={value <= min} onPress={() => onChange(value - 1)}
-          className={`min-h-11 min-w-11 items-center justify-center rounded-xl bg-[#303049] ${value <= min ? 'opacity-45' : ''}`}>
+          className={`min-h-11 min-w-11 items-center justify-center rounded-xl bg-surface-background ${value <= min ? 'opacity-45' : ''}`}>
           <Text className={ui.link}>−</Text>
         </Pressable>
         <Text className={ui.label}>{value}</Text>
         <Pressable accessibilityRole="button" accessibilityLabel={`Increase ${label} for ${exerciseName}`} disabled={value >= max}
           aria-disabled={value >= max} onPress={() => onChange(value + 1)}
-          className={`min-h-11 min-w-11 items-center justify-center rounded-xl bg-[#303049] ${value >= max ? 'opacity-45' : ''}`}>
+          className={`min-h-11 min-w-11 items-center justify-center rounded-xl bg-surface-background ${value >= max ? 'opacity-45' : ''}`}>
           <Text className={ui.link}>+</Text>
         </Pressable>
       </View>
@@ -107,20 +107,20 @@ export function Stepper({ label, exerciseName, value, min, max, onChange }: {
 
 export function DumbbellMark() {
   return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
-    className="h-13 w-13 rotate-[-25deg] flex-row items-center justify-center rounded-2xl bg-[#303049]">
-    <View className="h-6 w-2 rounded-sm bg-[#5438be]" /><View className="h-1 w-4 bg-[#5438be]" /><View className="h-6 w-2 rounded-sm bg-[#5438be]" />
+    className="h-13 w-13 rotate-[-25deg] flex-row items-center justify-center rounded-2xl bg-surface-background">
+    <View className="h-6 w-2 rounded-sm bg-primary" /><View className="h-1 w-4 bg-primary" /><View className="h-6 w-2 rounded-sm bg-primary" />
   </View>;
 }
 
 // Tailwind classes shared by the workout screens.
 export const ui = {
-  subtitle: 'text-base bg-muted',
+  subtitle: 'text-base text-muted',
   heading: 'text-xl font-extrabold text-text-primary',
   label: 'text-base font-bold text-text-primary',
-  caption: 'text-sm bg-muted',
-  badge: 'text-xs font-extrabold tracking-wider bg-muted',
-  link: 'text-base font-bold text-text-primary',
-  inset: 'gap-2 rounded-2xl bg-muted p-3.5',
+  caption: 'text-sm text-muted',
+  badge: 'text-xs font-extrabold tracking-wider text-muted',
+  link: 'text-base font-bold text-primary',
+  inset: 'gap-2 rounded-2xl bg-surface-background p-3.5',
   between: 'flex-row items-center justify-between gap-3',
   wrap: 'flex-row flex-wrap gap-2',
   section: 'gap-3',
diff --git a/src/Features/Workouts/Presentation/screens/ProgressPhotosGallaryScreen.tsx b/src/Features/Workouts/Presentation/screens/ProgressPhotosGallaryScreen.tsx
index 06fa22b..9410479 100644
--- a/src/Features/Workouts/Presentation/screens/ProgressPhotosGallaryScreen.tsx
+++ b/src/Features/Workouts/Presentation/screens/ProgressPhotosGallaryScreen.tsx
@@ -2,7 +2,7 @@ import {
     ActivityIndicator,
     Pressable,
     SectionList, Text,
-    useWindowDimensions, View,
+    useWindowDimensions, View, useColorScheme,
 } from "react-native";
 import { Image } from "expo-image";
 import {useProgressPhotos} from "@/Features/Workouts/Presentation/models/useProgressPhotos";
@@ -13,6 +13,7 @@ import {useMemo, useState} from "react";
 import {ProgressPhoto} from "@/Features/Workouts/domain/entities/ProgressPhoto";
 import {AccentButton} from "@/components/AccentButton";
 import {Ionicons} from "@react-native-vector-icons/ionicons";
+import {Colors} from "@/styles/Colors";
 
 const COLUMNS = 3;
 const GAP = 8;
@@ -20,6 +21,8 @@ const PADDING = 16;
 
 export default function ProgressPhotosScreen() {
     const { days, error, removePhoto, takePhoto } = useProgressPhotos();
+    const mode = useColorScheme() ?? "light";
+    const theme = Colors[mode];
 
     const sections = useMemo(() => {
         return days.map((day) => ({
@@ -112,7 +115,7 @@ export default function ProgressPhotosScreen() {
                             <Ionicons
                                 name="camera"
                                 size={36}
-                                color="gray"
+                                color={theme.muted}
                             />
                             <Text className="text-3xl font-bold text-center text-muted mt-4">
                                 { error != "" ? error : "Take photos to see how much you have improved!"  }
diff --git a/src/Features/Workouts/Presentation/screens/ProgressPhotosScreen.tsx b/src/Features/Workouts/Presentation/screens/ProgressPhotosScreen.tsx
index c36ac0f..833d9ad 100644
--- a/src/Features/Workouts/Presentation/screens/ProgressPhotosScreen.tsx
+++ b/src/Features/Workouts/Presentation/screens/ProgressPhotosScreen.tsx
@@ -8,7 +8,7 @@ const SafeAreaView = styled(RNSafeAreaView);
 
 export default function ProgressPhotosScreen() {
 
-    return <View className="flex-1 pl-4 pr-4 justify-center flex-row bg-[#18152b]">
+    return <View className="flex-1 pl-4 pr-4 justify-center flex-row bg-background">
         <GlobalGradientBackground/>
         <SafeAreaView className="flex-1 w-full max-w-2xl justify-center">
             <ScrollView>
diff --git a/src/Features/Workouts/Presentation/screens/WorkoutLogScreen.tsx b/src/Features/Workouts/Presentation/screens/WorkoutLogScreen.tsx
index 7782cbf..8248a66 100644
--- a/src/Features/Workouts/Presentation/screens/WorkoutLogScreen.tsx
+++ b/src/Features/Workouts/Presentation/screens/WorkoutLogScreen.tsx
@@ -48,13 +48,13 @@ export default function WorkoutLogScreen() {
       <Card>
         <Text className={ui.badge}>ONE SET AT A TIME</Text>
         <View className={ui.between}>
-          <View className={ui.grow}><Text className="text-3xl font-extrabold text-white">{completed.length}<Text className="text-lg font-medium text-gray-500"> / {allSets.length}</Text></Text>
+          <View className={ui.grow}><Text className="text-3xl font-extrabold text-text-primary">{completed.length}<Text className="text-lg font-medium text-muted"> / {allSets.length}</Text></Text>
             <Text className={ui.caption}>sets completed</Text></View>
-          <View className={ui.grow}><Text className="text-3xl font-extrabold text-white">{volume.toLocaleString()}</Text><Text className={ui.caption}>kg total volume</Text></View>
+          <View className={ui.grow}><Text className="text-3xl font-extrabold text-text-primary">{volume.toLocaleString()}</Text><Text className={ui.caption}>kg total volume</Text></View>
         </View>
         <View role="progressbar" accessibilityLabel="Completed workout sets" aria-valuemin={0} aria-valuemax={allSets.length} aria-valuenow={completed.length}
-          className="h-2 overflow-hidden rounded-full bg-[#303049]">
-          <View className="h-full rounded-full bg-[#5438be]" style={{ width: `${progress * 100}%` }} />
+          className="h-2 overflow-hidden rounded-full bg-surface-background">
+          <View className="h-full rounded-full bg-primary" style={{ width: `${progress * 100}%` }} />
         </View>
         <Text className={ui.caption}>Enter what you did, then tap the check. Use 0 kg for bodyweight. Weight is the total load used for that exercise.</Text>
       </Card>
@@ -74,19 +74,19 @@ export default function WorkoutLogScreen() {
           <TextInput accessibilityLabel={`${exerciseById[exercise.exerciseId].name}, set ${setIndex + 1}, weight in kilograms`}
             keyboardType="decimal-pad" value={set.weight} editable={!set.completed} maxLength={7} selectTextOnFocus
             onChangeText={weight => updateSet(exercise.exerciseId, set.id, { weight })}
-            className={`min-h-12 min-w-0 flex-1 rounded-xl border px-1 py-2.5 text-center text-base ${set.completed ? 'border-[#315349] text-green-300' : 'border-gray-500 text-white'}`} />
+            className={`min-h-12 min-w-0 flex-1 rounded-xl border px-1 py-2.5 text-center text-base ${set.completed ? 'border-green-500 text-green-500' : 'border-border text-text-primary'}`} />
           <TextInput accessibilityLabel={`${exerciseById[exercise.exerciseId].name}, set ${setIndex + 1}, reps`}
             keyboardType="number-pad" value={set.reps} editable={!set.completed} maxLength={3} selectTextOnFocus
             onChangeText={reps => updateSet(exercise.exerciseId, set.id, { reps })}
-            className={`min-h-12 min-w-0 flex-1 rounded-xl border px-1 py-2.5 text-center text-base ${set.completed ? 'border-[#315349] text-green-300' : 'border-gray-500 text-white'}`} />
+            className={`min-h-12 min-w-0 flex-1 rounded-xl border px-1 py-2.5 text-center text-base ${set.completed ? 'border-green-500 text-green-500' : 'border-border text-text-primary'}`} />
           <Pressable accessibilityRole="checkbox" aria-checked={set.completed}
             accessibilityLabel={`${exerciseById[exercise.exerciseId].name}, set ${setIndex + 1} complete`}
             onPress={() => {
               if (!set.completed && !validSet(set)) { setInvalidSetId(set.id); setError(`Check set ${setIndex + 1}: use 1–999 reps and 0–2,000 kg (up to 2 decimals).`); return; }
               setError('');
               updateSet(exercise.exerciseId, set.id, { completed: !set.completed });
-            }} className={`min-h-12 w-11 items-center justify-center rounded-xl border ${set.completed ? 'border-green-300 bg-green-300' : 'border-[#303049] bg-[#303049]'}`}>
-            <Text className={`text-xl font-extrabold ${set.completed ? 'text-[#18152b]' : 'text-gray-300'}`}>✓</Text>
+            }} className={`min-h-12 w-11 items-center justify-center rounded-xl border ${set.completed ? 'border-green-500 bg-green-500' : 'border-border bg-surface-background'}`}>
+            <Text className={`text-xl font-extrabold ${set.completed ? 'text-white' : 'text-text-secondary'}`}>✓</Text>
           </Pressable>
         </View>)}
         {!!error && exercise.sets.some(set => set.id === invalidSetId) && <Message error>{error}</Message>}
diff --git a/src/Features/Workouts/Presentation/screens/WorkoutPlanScreen.tsx b/src/Features/Workouts/Presentation/screens/WorkoutPlanScreen.tsx
index 5e281cc..8cf6eac 100644
--- a/src/Features/Workouts/Presentation/screens/WorkoutPlanScreen.tsx
+++ b/src/Features/Workouts/Presentation/screens/WorkoutPlanScreen.tsx
@@ -68,13 +68,13 @@ export default function WorkoutPlanScreen() {
           const isSelected = selected.some(item => item.exerciseId === exercise.id);
           return <Pressable key={exercise.id} accessibilityRole="checkbox" aria-checked={isSelected}
             accessibilityLabel={`${exercise.name}, ${exercise.muscle}, ${exercise.equipment}`} onPress={() => toggleExercise(exercise.id)}
-            className={`min-h-19 flex-row items-center gap-3 rounded-2xl border p-3.5 active:opacity-45 ${isSelected ? 'border-[#5438be] bg-[#303049]' : 'border-[#303049]'}`}>
+            className={`min-h-19 flex-row items-center gap-3 rounded-2xl border p-3.5 active:opacity-45 ${isSelected ? 'border-primary bg-surface-background' : 'border-border'}`}>
             <View className={ui.grow}>
               <Text className={ui.label}>{exercise.name}</Text>
               <Text className={ui.caption}>{exercise.muscle} · {exercise.equipment}</Text>
             </View>
-            <View className={`h-7 w-7 items-center justify-center rounded-lg border border-[#5438be] ${isSelected ? 'bg-[#5438be]' : ''}`}>
-              <Text className="text-lg font-bold text-white">{isSelected ? '✓' : '+'}</Text>
+            <View className={`h-7 w-7 items-center justify-center rounded-lg border border-primary ${isSelected ? 'bg-primary' : ''}`}>
+              <Text className={`text-lg font-bold ${isSelected ? 'text-white' : 'text-primary'}`}>{isSelected ? '✓' : '+'}</Text>
             </View>
           </Pressable>;
         })}
diff --git a/src/Features/Workouts/Presentation/screens/WorkoutsScreen.tsx b/src/Features/Workouts/Presentation/screens/WorkoutsScreen.tsx
index bf9acbf..f69dc53 100644
--- a/src/Features/Workouts/Presentation/screens/WorkoutsScreen.tsx
+++ b/src/Features/Workouts/Presentation/screens/WorkoutsScreen.tsx
@@ -17,7 +17,7 @@ export default function WorkoutsScreen() {
           <Text className={ui.badge}>{draft ? 'SESSION IN PROGRESS' : 'READY WHEN YOU ARE'}</Text>
           <DumbbellMark />
         </View>
-        <Text className="text-3xl font-extrabold tracking-tight text-white">{draft?.planName ?? featured?.name ?? 'Build your next routine'}</Text>
+        <Text className="text-3xl font-extrabold tracking-tight text-text-primary">{draft?.planName ?? featured?.name ?? 'Build your next routine'}</Text>
         <Text className={ui.subtitle}>{draft
           ? 'Pick up where you left off. Your sets are waiting.'
           : 'Turn a little time for yourself into a habit that lasts.'}</Text>
@@ -34,8 +34,8 @@ export default function WorkoutsScreen() {
           { value: weeklyStats.workouts.toString(), label: 'Workouts' },
           { value: weeklyStats.sets.toString(), label: 'Sets done' },
           { value: weeklyStats.volume.toLocaleString(), label: 'Volume (kg)' },
-        ].map(stat => <View key={stat.label} className="flex-1 gap-1 rounded-2xl bg-[#26263b] p-3">
-          <Text className="text-2xl font-extrabold text-white">{stat.value}</Text>
+        ].map(stat => <View key={stat.label} className="flex-1 gap-1 rounded-2xl bg-surface-background p-3">
+          <Text className="text-2xl font-extrabold text-text-primary">{stat.value}</Text>
           <Text className={ui.caption}>{stat.label}</Text>
         </View>)}
       </View>
@@ -55,14 +55,14 @@ export default function WorkoutsScreen() {
             const key = dateKey(date);
             const day = schedule.find(item => item.date === key);
             const isToday = key === dateKey(new Date());
-            const dot = day?.type === 'Workout' ? 'border border-[#18152b] bg-blue-300'
-              : day?.type === 'Rest day' ? 'border border-green-800 bg-green-300' : 'bg-gray-600';
+            const dot = day?.type === 'Workout' ? 'border border-background bg-blue-400'
+              : day?.type === 'Rest day' ? 'border border-background bg-green-500' : 'bg-muted';
             return <Pressable key={key} accessibilityRole="button"
               accessibilityLabel={`${date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}, ${day?.type ?? 'Unscheduled'}`}
               onPress={() => router.push({ pathname: '/workouts/schedule', params: { date: key } })}
-              className={`min-h-20 flex-1 items-center justify-center gap-2 rounded-xl ${isToday ? 'bg-[#5438be]' : 'bg-[#303049]'}`}>
-              <Text className={`text-xs font-semibold ${isToday ? 'text-white' : 'text-gray-300'}`}>{date.toLocaleDateString('en', { weekday: 'short' }).slice(0, 1)}</Text>
-              <Text className="text-lg font-extrabold text-white">{date.getDate()}</Text>
+              className={`min-h-20 flex-1 items-center justify-center gap-2 rounded-xl ${isToday ? 'bg-primary' : 'bg-surface-background'}`}>
+              <Text className={`text-xs font-semibold ${isToday ? 'text-white' : 'text-text-secondary'}`}>{date.toLocaleDateString('en', { weekday: 'short' }).slice(0, 1)}</Text>
+              <Text className={`text-lg font-extrabold ${isToday ? 'text-white' : 'text-text-primary'}`}>{date.getDate()}</Text>
               <View className={`h-1.5 w-1.5 rounded-full ${dot}`} />
             </Pressable>;
           })}
@@ -90,8 +90,8 @@ export default function WorkoutsScreen() {
             <DumbbellMark />
           </View>
           <View className={ui.wrap}>
-            <Text className="rounded-lg bg-[#303049] px-2.5 py-2 text-xs text-gray-300">{plan.goal}</Text>
-            <Text className="rounded-lg bg-[#303049] px-2.5 py-2 text-xs text-gray-300">{plan.daysPerWeek} days / week</Text>
+            <Text className="rounded-lg bg-surface-background px-2.5 py-2 text-xs text-text-secondary">{plan.goal}</Text>
+            <Text className="rounded-lg bg-surface-background px-2.5 py-2 text-xs text-text-secondary">{plan.daysPerWeek} days / week</Text>
           </View>
           <View className={ui.wrap}>
             <Chip label="Edit plan" selected={false}
diff --git a/src/app/(tabs)/workouts/_layout.tsx b/src/app/(tabs)/workouts/_layout.tsx
index 3b6b712..042b55d 100644
--- a/src/app/(tabs)/workouts/_layout.tsx
+++ b/src/app/(tabs)/workouts/_layout.tsx
@@ -1,9 +1,19 @@
-import { Stack } from 'expo-router';
-
+import {DarkTheme, DefaultTheme, Stack, ThemeProvider} from 'expo-router';
+import {useColorScheme} from 'react-native';
+import {Colors} from '@/styles/Colors';
 
 export default function WorkoutLayout() {
+    const mode = useColorScheme() ?? 'light';
+    const theme = Colors[mode];
 
-  return (
-        <Stack screenOptions={{ headerShown: false }} />
-  );
+    return (
+        <ThemeProvider value={mode === 'dark' ? DarkTheme : DefaultTheme}>
+            <Stack
+                screenOptions={{
+                    headerShown: false,
+                    contentStyle: {backgroundColor: theme.background},
+                }}
+            />
+        </ThemeProvider>
+    );
 }
```
