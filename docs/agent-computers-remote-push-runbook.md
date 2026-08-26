# Agent Computers — Remote Push Install Runbook

คู่มือติดตั้ง Agent Computers ทีละหลายเครื่องพร้อมกันผ่าน PowerShell Remoting (WinRM) — สำหรับตอน
rollout ให้ทั้งองค์กร โดยไม่ต้องเดินไปติดตั้งทีละเครื่องด้วยมือ **องค์กรนี้ไม่มี Active Directory**
(เครือข่ายแบบ workgroup ล้วน) จึงไม่มี GPO ให้ใช้ — ใช้ credential local admin เดียวกันทุกเครื่องแทน

## ภาพรวม

1. ดาวน์โหลด **ตัวติดตั้งจริง** (`agent-computers-install.ps1`, มี secret ฝังอยู่) จากหน้า
   `/agent-computers/devices` ปุ่ม "ดาวน์โหลด Agent Installer (.zip)" แล้วแตกไฟล์ .zip
2. ดาวน์โหลด **สคริปต์ push** (`agent-computers-remote-push.ps1`, ไม่มี secret ฝังอยู่ — งานเดียวคือ
   เรียกตัวติดตั้งจริงผ่าน remoting) จากปุ่ม "ดาวน์โหลดสคริปต์ Push ระยะไกล (.ps1)" หน้าเดียวกัน
3. เตรียมเครื่องเป้าหมายให้รับ remoting ได้ (ทำครั้งเดียวต่อเครื่อง — ดูหัวข้อด้านล่าง)
4. รันสคริปต์ push จากเครื่องแอดมิน ชี้ไปที่รายชื่อเครื่องเป้าหมาย

## เตรียมเครื่องแอดมิน (เครื่องที่จะรันสคริปต์ push)

เปิด PowerShell **as Administrator** บนเครื่องของแอดมินเอง แล้วอนุญาตให้เชื่อมต่อไปยังเครื่องเป้าหมาย
ทุกเครื่อง (จำเป็นเพราะเป็น workgroup ไม่มี Kerberos ให้เชื่อถือกันเอง):

```powershell
Set-Item WSMan:\localhost\Client\TrustedHosts -Value "*" -Force
# หรือจำกัดเฉพาะช่วง IP ของโรงพยาบาลแทน "*" ถ้าอยากปลอดภัยกว่านี้ เช่น "10.0.0.*"
Restart-Service WinRM
```

## เตรียมเครื่องเป้าหมายแต่ละเครื่อง (ทำครั้งเดียวต่อเครื่อง)

**ทำตอนอยู่หน้าเครื่องนั้น (หรือผ่านการเข้าถึงอื่นที่มีอยู่แล้ว) — เป็นขั้นตอนที่หลีกเลี่ยงไม่ได้ ต้องแตะ
เครื่องอย่างน้อย 1 ครั้งก่อน push ได้ ทำพร้อมกับตอนที่เพิ่ม Sangfor AV exclusion ที่ต้องทำอยู่แล้ว**

1. เปิดใช้งาน WinRM:
   ```powershell
   winrm quickconfig -quiet
   ```
2. **จุดที่พลาดบ่อยที่สุดในเครือข่ายแบบ workgroup**: local admin account ที่ไม่ใช่ `Administrator`
   ตัวจริง (built-in) จะได้ token แบบถูกกรองสิทธิ์ (ไม่ใช่ admin เต็ม) เวลาเชื่อมต่อผ่านเครือข่าย ทำให้
   ติดตั้งไม่สำเร็จเงียบๆ (permission denied) แม้ credential จะถูกต้อง แก้ด้วยการตั้งค่า registry นี้
   ที่**เครื่องเป้าหมายทุกเครื่อง**:
   ```powershell
   New-ItemProperty -Path HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System `
     -Name LocalAccountTokenFilterPolicy -Value 1 -PropertyType DWord -Force
   ```
   (ถ้าใช้ built-in `Administrator` account ล้วนๆ ไม่ต้องตั้งค่านี้ก็ได้ — แต่ส่วนใหญ่ในทางปฏิบัติ IT
   จะสร้าง local admin ชื่ออื่นไว้ใช้ร่วมกันมากกว่า)

### ถ้า WinRM เปิดไม่ได้ (fallback: PsExec)

บางเครื่องอาจมีนโยบาย/firewall กัน WinRM ไว้ — ใช้ [PsExec](https://learn.microsoft.com/sysinternals/downloads/psexec)
(Sysinternals) แทนได้ ติดตั้งทีละเครื่องแบบ manual:

```
psexec \\HOSTNAME -u ADMINUSER -p ADMINPASS -c agent-computers-install.ps1 -Install
```

`-c` จะคัดลอกไฟล์ไปที่เครื่องเป้าหมายให้ก่อนรัน — ไม่ต้อง remoting/WinRM เลย เหมาะกับเครื่องส่วนน้อยที่
เปิด WinRM ไม่ได้ ใช้คู่กับสคริปต์ push (ซึ่งใช้ WinRM) สำหรับเครื่องส่วนใหญ่

## รันสคริปต์ push

1. สร้างไฟล์รายชื่อเครื่องเป้าหมาย `computers.txt` — 1 hostname หรือ IP ต่อบรรทัด:
   ```
   PC-ACC-01
   PC-ACC-02
   10.0.1.55
   ```
2. รัน:
   ```powershell
   .\agent-computers-remote-push.ps1 -ComputerList .\computers.txt -InstallerPath .\agent-computers-install.ps1
   ```
3. ใส่ credential local admin ที่ prompt ขึ้นมา (ใช้ credential เดียวกันได้ทุกเครื่องถ้าตั้งรหัสผ่าน
   local admin เหมือนกันไว้ตั้งแต่ต้น)
4. รอจนสคริปต์แสดงตารางสรุปท้ายสุด (Succeeded / Failed / Unreachable ต่อเครื่อง)

## ตรวจผลหลัง push

- เปิด `/agent-computers/rollout` — จำนวน "ลง Agent แล้ว" ควรเพิ่มขึ้นภายในไม่กี่นาที (heartbeat แรก
  ยิงทันทีตอนติดตั้งเสร็จ ไม่ต้องรอ 20 นาที)
- เครื่องที่ขึ้น "Unreachable" หรือ "Failed" ในสรุป — เช็คทีละเครื่องว่า WinRM เปิดหรือยัง (ขั้นตอนเตรียม
  เครื่องด้านบน) แล้ว push ซ้ำเฉพาะเครื่องนั้น หรือใช้ PsExec fallback

## หมายเหตุ

- `agent-computers-install.ps1 -Install` รันซ้ำได้อย่างปลอดภัย (idempotent) — ถ้า push ซ้ำเครื่องที่
  ติดตั้งแล้ว แค่ลงทะเบียน Scheduled Task ใหม่ทับของเดิม ไม่มีผลเสีย ทดสอบ dry-run กับเครื่องที่เคย
  ติดตั้ง manual ไว้แล้ว 1 เครื่องก่อนสั่ง push จริงกับเครื่องที่ยังไม่เคยลงได้
- สคริปต์ push **ไม่มี secret ฝังอยู่เลย** — ความปลอดภัยของ secret ขึ้นกับตัวติดตั้งจริง
  (`agent-computers-install.ps1`) ที่ดาวน์โหลดมาแยกเท่านั้น อย่าแชร์ไฟล์ตัวติดตั้งจริงเกินความจำเป็น
