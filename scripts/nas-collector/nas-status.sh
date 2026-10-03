#!/bin/sh
# สคริปต์บน Synology (Control Panel > Task Scheduler > Scheduled Task > User-defined script)
# ผู้ใช้: root · ทุก 1 ชั่วโมง · อ่านอย่างเดียว — เขียนเฉพาะไฟล์สถานะลงโฟลเดอร์ nas-Status (S ตัวใหญ่)
#
# ผลลัพธ์: /volume1/nas-Status/status.json = { collectedAt, dsmVersion, loadInfo, smart }
#   smart = { "sata1": { "powerOnHours": 18400 }, ... } อ่านด้วย smartctl (ส่วนนี้ไม่มีก็ได้ เว็บรองรับ)
OUT=/volume1/nas-Status
TMP="$OUT/status.json.tmp"

INFO=$(/usr/syno/bin/synowebapi --exec api=SYNO.Storage.CGI.Storage method=load_info version=1 2>"$OUT/last-error.txt" | sed -n '/^{/,$p')
case "$INFO" in
  "{"*) ;;
  *) echo "load_info ไม่ได้ JSON" >> "$OUT/last-error.txt"; exit 1 ;;
esac

# ชั่วโมงใช้งาน (SMART attribute 9 Power_On_Hours) ของดิสก์แต่ละลูก — ข้ามลูกที่อ่านไม่ได้
SMARTCTL=$(command -v smartctl 2>/dev/null || echo /usr/bin/smartctl)
SMART=""
for dev in /dev/sata[0-9] /dev/sata[0-9][0-9]; do
  [ -e "$dev" ] || continue
  name=${dev#/dev/}
  h=$("$SMARTCTL" -A -d sat "$dev" 2>/dev/null | awk '$2=="Power_On_Hours" {print $10; exit}')
  h=${h%%[!0-9]*}
  [ -n "$h" ] || continue
  [ -n "$SMART" ] && SMART="$SMART,"
  SMART="$SMART\"$name\":{\"powerOnHours\":$h}"
done

DSMVER=$(grep '^productversion=' /etc.defaults/VERSION | cut -d'"' -f2)
DSMBUILD=$(grep '^buildnumber=' /etc.defaults/VERSION | cut -d'"' -f2)
NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
printf '{"collectedAt":"%s","dsmVersion":"%s-%s","loadInfo":%s,"smart":{%s}}\n' "$NOW" "$DSMVER" "$DSMBUILD" "$INFO" "$SMART" > "$TMP" && mv -f "$TMP" "$OUT/status.json"
