#!/usr/bin/env bash
# สร้าง SEMed Signage TV (.apk) โดยไม่ใช้ Gradle — ใช้แค่ JDK 17 + Android build-tools 34
#   bash android/signage-tv/build.sh
# เครื่องมืออยู่ที่ $SEMED_ANDROID (ค่าเริ่มต้น ~/.semed-android: jdk-17*/ และ sdk/) — วิธีติดตั้งอยู่ใน README.md
# ผลลัพธ์: android/signage-tv/out/semed-signage-<version>.apk (เซ็นด้วย keystore ใน ~/.semed-android — เก็บไว้ ไม่งั้นติดตั้งทับเวอร์ชันเก่าไม่ได้)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
TOOLS="${SEMED_ANDROID:-$HOME/.semed-android}"
JDK="$(ls -d "$TOOLS"/jdk-17* | head -1)"
BT="$TOOLS/sdk/build-tools/34.0.0"
JAR="$TOOLS/sdk/platforms/android-34/android.jar"
VERSION="$(sed -n 's/.*android:versionName="\([^"]*\)".*/\1/p' "$HERE/AndroidManifest.xml")"
OUT="$HERE/out"; B="$OUT/build"
export JAVA_HOME="$JDK"
rm -rf "$B"; mkdir -p "$B/res" "$B/gen" "$B/classes"

"$BT/aapt2.exe" compile --dir "$HERE/res" -o "$B/res/res.zip"
"$BT/aapt2.exe" link -o "$B/base.apk" -I "$JAR" --manifest "$HERE/AndroidManifest.xml" --java "$B/gen" "$B/res/res.zip" --auto-add-overlay
"$JDK/bin/javac.exe" -encoding UTF-8 -source 8 -target 8 -Xlint:-options -bootclasspath "$JAR" -d "$B/classes" \
  $(find "$HERE/src" "$B/gen" -name '*.java')
"$BT/d8.bat" --release --min-api 23 --lib "$JAR" --output "$B" $(find "$B/classes" -name '*.class')
cp "$B/base.apk" "$B/unaligned.apk"
(cd "$B" && "$JDK/bin/jar.exe" uf unaligned.apk classes.dex)
"$BT/zipalign.exe" -f -p 4 "$B/unaligned.apk" "$B/aligned.apk"

KS="$TOOLS/semed-signage.keystore"
if [ ! -f "$KS" ]; then
  "$JDK/bin/keytool.exe" -genkeypair -keystore "$KS" -alias semed -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass semedsignage -keypass semedsignage -dname "CN=SEMed Signage, O=SEMed, C=TH"
fi
APK="$OUT/semed-signage-$VERSION.apk"
"$BT/apksigner.bat" sign --ks "$KS" --ks-pass pass:semedsignage --key-pass pass:semedsignage --out "$APK" "$B/aligned.apk"
"$BT/apksigner.bat" verify "$APK"
ls -la "$APK"
