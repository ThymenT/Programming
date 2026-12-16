#!/bin/bash
# Installs what build.sh needs in a fresh container: Android command-line tools,
# build-tools 36.0.0 and platform android-36 (into $SDK, default /opt/android-sdk).
# Java 21 and node/npm are already in the standard cloud image.
set -euo pipefail
SDK=${SDK:-/opt/android-sdk}
if [ ! -x "$SDK/cmdline-tools/latest/bin/sdkmanager" ]; then
  mkdir -p "$SDK/cmdline-tools"
  T=$(mktemp -d)
  curl -fsSLo "$T/clt.zip" https://dl.google.com/android/repository/commandlinetools-linux-13114758_latest.zip
  unzip -q -o "$T/clt.zip" -d "$T"
  rm -rf "$SDK/cmdline-tools/latest" && mv "$T/cmdline-tools" "$SDK/cmdline-tools/latest"
  rm -rf "$T"
fi
yes | "$SDK/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$SDK" --licenses >/dev/null 2>&1 || true
"$SDK/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$SDK" "build-tools;36.0.0" "platforms;android-36" >/dev/null
echo "Android SDK ready in $SDK"
