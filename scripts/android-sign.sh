#!/usr/bin/env bash
# امضای APK. اگر Secret تعریف نشده باشد از کلید داخل ریپو (signing/) استفاده می‌شود.
# مهم: برای اینکه نسخه جدید روی قدیمی نصب شود، کلید امضا باید همیشه یکی باشد.
set -euo pipefail
IN=android/app/build/outputs/apk/release/app-release-unsigned.apk
OUT="${1:?output apk path}"
KS=signing/kimia-release.p12; ALIAS=kimia; PASS=kimia-ceram-demo
if [ -n "${ANDROID_KEYSTORE_BASE64:-}" ]; then
  echo "$ANDROID_KEYSTORE_BASE64" | base64 -d > "$RUNNER_TEMP/release.keystore"
  KS="$RUNNER_TEMP/release.keystore"; ALIAS="${ANDROID_KEY_ALIAS:?}"; PASS="${ANDROID_KEYSTORE_PASSWORD:?}"
fi
BT=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
"$BT/zipalign" -f -p 4 "$IN" "$RUNNER_TEMP/aligned.apk"
"$BT/apksigner" sign --ks "$KS" --ks-key-alias "$ALIAS" --ks-pass "pass:$PASS" --key-pass "pass:$PASS" --out "$OUT" "$RUNNER_TEMP/aligned.apk"
"$BT/apksigner" verify "$OUT"
