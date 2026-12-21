#!/usr/bin/env bash
# بعد از `npx cap add android`: نسخه، آیکون
set -euo pipefail
VERSION_NAME="${APP_VERSION:?}"
VERSION_CODE="${VERSION_CODE:?}"
G=android/app/build.gradle
sed -i -E "s/versionCode [0-9]+/versionCode ${VERSION_CODE}/; s/versionName \"[^\"]*\"/versionName \"${VERSION_NAME}\"/" "$G"
grep -q "versionCode ${VERSION_CODE}" "$G" || { echo "versionCode patch failed"; exit 1; }
grep -q "versionName \"${VERSION_NAME}\"" "$G" || { echo "versionName patch failed"; exit 1; }
RES=android/app/src/main/res
rm -rf "$RES"/mipmap-anydpi-v26
cp -r android-res/* "$RES"/
