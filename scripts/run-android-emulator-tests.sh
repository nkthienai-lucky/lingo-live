#!/usr/bin/env bash
set -euo pipefail

API_LEVEL="${1:-34}"

(
  cd android
  chmod +x ./gradlew
  ./gradlew :app:connectedDebugAndroidTest --no-daemon
  ./gradlew :app:installDebug --no-daemon
)

adb shell pm grant com.lingolive.app android.permission.RECORD_AUDIO || true
if [ "${API_LEVEL}" -ge 31 ]; then
  adb shell pm grant com.lingolive.app android.permission.BLUETOOTH_CONNECT || true
fi

adb logcat -c
adb shell am start -W -n com.lingolive.app/.MainActivity
sleep 4
adb emu gsm call 5551234 || true
sleep 2
adb emu gsm cancel 5551234 || true
sleep 2

APP_PID="$(adb shell pidof -s com.lingolive.app || true)"
echo "Running MainActivity PID: ${APP_PID}"
if [ -z "${APP_PID}" ]; then
  adb logcat -d | tail -n 120
  exit 1
fi

if adb logcat -d | grep -E "FATAL EXCEPTION|AndroidRuntime.*com\.lingolive\.app"; then
  echo "Detected fatal crash in logcat"
  exit 1
fi
