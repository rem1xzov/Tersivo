#!/usr/bin/env bash
# Release gate: the APK distributed to the user is the file we install and play.
# Needs the public Ubuntu runner with Android tools and KVM, no project keystore.
set -euo pipefail
cd "$(dirname "$0")/.."
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:?Set ANDROID_HOME to the Android SDK}}"
export ANDROID_HOME="$sdk" ANDROID_SDK_ROOT="$sdk"
export PATH="$sdk/cmdline-tools/latest/bin:$sdk/platform-tools:$sdk/emulator:$PATH"
mkdir -p release-assets
image='system-images;android-35;google_apis;x86_64'
sdkmanager 'platform-tools' 'emulator' 'platforms;android-35' 'build-tools;35.0.0' "$image"
apk="$PWD/release-assets/RailRunner-Android-debug.apk"
CHROME_EXECUTABLE="$(command -v google-chrome)" node tools/android-export-test.cjs --apk "$apk"
"$sdk/build-tools/35.0.0/apksigner" verify --verbose "$apk"
"$sdk/build-tools/35.0.0/aapt" dump badging "$apk" | sed -n '1,10p'

# Only grant this job's ephemeral account access to the emulator device.
test -c /dev/kvm || { echo "Android smoke requires a KVM-enabled runner"; exit 1; }
if [[ ! -r /dev/kvm || ! -w /dev/kvm ]]; then sudo setfacl -m "u:$(id -un):rw" /dev/kvm; fi
printf 'no\n' | avdmanager create avd --name tersivo-release -k "$image" --device pixel --force
log="${RUNNER_TEMP:-/tmp}/tersivo-emulator.log"
emulator @tersivo-release -port 5554 -no-window -no-audio -no-snapshot -no-boot-anim -gpu swiftshader -accel on -cores 2 -memory 3072 >"$log" 2>&1 &
emu=$!
export ANDROID_SERIAL=emulator-5554
cleanup() {
  result=$?
  if ((result)); then tail -n 100 "$log" || true; timeout 12 adb logcat -d -t 150 || true; fi
  timeout 8 adb emu kill >/dev/null 2>&1 || true
  kill "$emu" >/dev/null 2>&1 || true
}
trap cleanup EXIT
adb start-server
for ((i=0;i<180;i++)); do
  kill -0 "$emu" || { echo "Emulator exited before boot"; exit 1; }
  [[ "$(timeout 5 adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)" == 1 ]] && break
  sleep 3
done
[[ "$(timeout 10 adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
timeout 240 node tools/android-emulator-smoke.cjs "$apk"
