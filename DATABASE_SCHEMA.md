# SEMed IT Inventory — Database Schema Documentation

> ⚠️ **ครอบคลุมเฉพาะ core inventory tables** (17 ตารางด้านล่าง ตรงกับสโคปของ Excel เดิม
> FM-IT-18) ระบบจริงตอนนี้มีมากกว่านี้มาก (`prisma/schema.prisma` มี ~93 models) รวมโมดูล
> ยืม-คืนอุปกรณ์ (`AssetLoan`), ระบบซ่อม (`RepairTicket`/`RepairRequest`), จัดซื้อ/เบิกของ
> (`ProcurementRequest`, `StockItem`), PM/บำรุงรักษา (`MaintenanceVisit`, `PmSchedule`),
> IPAM/แร็ค (`Rack`, `NetworkPort`), ผังชั้น (`FloorPlan`, `FloorRoom`), งบประมาณ
> (`BudgetPlan`, `Expense`), Knowledge Base (`KbArticle`), Agent/telemetry (`AgentDevice*`)
> และอื่นๆ **สำหรับตารางเหล่านี้ ให้ดู `prisma/schema.prisma` เป็นแหล่งความจริงโดยตรง**
> เอกสารนี้ไม่ได้ sync ตามเพราะจะล้าสมัยเร็วเกินไป

## ER Diagram (Overview)

```
sites ──────────────────────────────────────────────────────┐
  │ 1                                                        │
  │ N                                                        │
departments ────────────────────────────────────────────────┤
  │ 1                                                        │
  │ N                                                        │
employees ──────────────────────────────────────────────┐   │
                                                         │   │
vendors ─────────────────────────────────────────────┐  │   │
                                                      │  │   │
asset_categories ─────────────────────────────────┐  │  │   │
                                                   │  │  │   │
                                           assets ◄─┘  │  │   │
                                               │   ◄───┘  │   │
                                               │   ◄───────┘   │
                                               │   ◄────────────┘
                          ┌────────────────────┼────────────────────┐
                          ▼                    ▼                    ▼
              asset_computer_specs    asset_ups_details    asset_mobile_details
              asset_phone_details     asset_tv_details     asset_printer_details
              asset_network_details   software_licenses

                          ▼                    ▼                    ▼
                  asset_movements    asset_inspections    alert_notifications
```

---

## Tables

### 1. `sites` — สถานที่/อาคาร
| Column | Type | Description |
|--------|------|-------------|
| id | SERIAL PK | |
| code | VARCHAR(10) UNIQUE | '111', '115', '123' |
| name | VARCHAR(100) | ชื่ออาคาร |
| address | TEXT | ที่อยู่ |

### 2. `departments` — แผนก
| Column | Type | Description |
|--------|------|-------------|
| id | SERIAL PK | |
| code | VARCHAR(10) UNIQUE | '10xx', '21xx', ... |
| name | VARCHAR(100) | ชื่อแผนก |
| site_id | FK → sites | อาคารหลัก |

### 3. `employees` — พนักงาน
| Column | Type | Description |
|--------|------|-------------|
| id | SERIAL PK | |
| employee_code | VARCHAR(20) UNIQUE | รหัสพนักงาน |
| full_name | VARCHAR(100) | ชื่อ-นามสกุล |
| email | VARCHAR(100) UNIQUE | อีเมล |
| department_id | FK → departments | แผนก |
| is_active | BOOLEAN | ยังทำงานอยู่หรือไม่ |

### 4. `vendors` — ร้านค้า/ผู้จำหน่าย
| Column | Type | Description |
|--------|------|-------------|
| id | SERIAL PK | |
| name | VARCHAR(200) | ชื่อร้าน/บริษัท เช่น 'Advice', '2beshop', 'JIB' |
| contact | VARCHAR(100) | ผู้ติดต่อ |
| phone | VARCHAR(50) | เบอร์โทร |
| website | VARCHAR(200) | เว็บไซต์ |

### 5. `asset_categories` — ประเภทอุปกรณ์
| Column | Type | Description |
|--------|------|-------------|
| id | SERIAL PK | |
| code | VARCHAR(5) UNIQUE | '01'–'15' |
| name_en | VARCHAR(100) | 'COMPUTER' |
| name_th | VARCHAR(100) | 'เครื่องคอมพิวเตอร์' |

---

### 6. `assets` — ตารางหลักอุปกรณ์ทุกชนิด ⭐
| Column | Type | Description |
|--------|------|-------------|
| id | SERIAL PK | |
| asset_id | VARCHAR(20) UNIQUE | **รหัส SSCCNNNN** เช่น '11001005' |
| asset_code | VARCHAR(50) | label ติดที่เครื่อง |
| category_id | FK → asset_categories | ประเภท |
| device_name | VARCHAR(100) | 'PC-10-01', 'NB-10-05' |
| brand | VARCHAR(100) | ยี่ห้อ |
| series | VARCHAR(100) | รุ่น |
| serial_no | VARCHAR(100) | Serial Number |
| department_id | FK → departments | แผนกที่ใช้ |
| location | VARCHAR(100) | ห้อง/ชั้น เช่น '115/3' |
| site_id | FK → sites | อาคาร |
| assigned_to | FK → employees | ผู้ใช้งานปัจจุบัน |
| assigned_date | DATE | วันที่จ่ายให้พนักงาน |
| date_added | DATE | วันที่รับเข้าคลัง |
| purchase_price | NUMERIC(12,2) | ราคาซื้อ (บาท) |
| vendor_id | FK → vendors | ร้านที่ซื้อ |
| warranty_end | DATE | วันหมดประกัน |
| warranty_advice | TEXT | note เพิ่มเติมประกัน |
| **status** | ENUM | `active` \| `spare` \| `repair` \| `retired` \| `lost` |
| remark | TEXT | หมายเหตุ |

---

### 7. `asset_computer_specs` — รายละเอียด Computer (01)
| Column | Type | Description |
|--------|------|-------------|
| asset_id | FK → assets PK | |
| device_type | VARCHAR(20) | 'PC', 'Notebook', 'AIO', 'Mini PC', 'SERVER' |
| cpu | VARCHAR(200) | เช่น 'Intel Core i5-12500 @ 3.00GHz' |
| ram | VARCHAR(100) | เช่น 'DDR4 24 GB' |
| vga | VARCHAR(200) | การ์ดจอ |
| monitor_info | VARCHAR(200) | จอที่ใช้อยู่ |
| os_license_type | ENUM | OEM \| FPP \| HOME \| HOME_OEM \| PRO \| VOLUME \| LINUX \| NONE |
| os_genuine | BOOLEAN | ลิขสิทธิ์แท้ |
| **os_product_key** | TEXT | 🔒 Windows Key (encrypted) |
| **ms_product_key** | TEXT | 🔒 MS Product Key (encrypted) |
| edr_installed | BOOLEAN | ติดตั้ง EDR แล้ว |
| **anydesk_id** | VARCHAR(100) | AnyDesk ID |
| **anydesk_pass** | TEXT | 🔒 AnyDesk Password (encrypted) |
| **ubuntu_id** | VARCHAR(100) | Ubuntu username |
| **ubuntu_pass** | TEXT | 🔒 Ubuntu password (encrypted) |
| **om_id** | VARCHAR(100) | OM username |
| **om_pass** | TEXT | 🔒 OM password (encrypted) |
| ups_asset_id | FK → assets | UPS ที่ต่ออยู่ |
| ups_battery_exp | DATE | วันหมดประกันแบตเตอรี่ UPS |
| inspection_2567 | VARCHAR(50) | ผล inspection ปี 2567 |
| inspection_2568 | VARCHAR(50) | ผล inspection ปี 2568 |

### 8. `asset_ups_details` — รายละเอียด UPS (05)
| Column | Type | Description |
|--------|------|-------------|
| asset_id | FK → assets PK | |
| ups_type | VARCHAR(100) | '800VA Line Interactive', 'T-1500 V2' |
| battery_serial_no | VARCHAR(100) | Serial ของแบต |
| battery_replacement_count | INT | เปลี่ยนแบตไปแล้วกี่ครั้ง |
| last_battery_change_date | DATE | ครั้งล่าสุด |
| next_battery_change_date | DATE | กำหนดเปลี่ยนครั้งถัดไป (+2 ปี) |

### 9. `asset_mobile_details` — รายละเอียด Tablet/Mobile (07, 09)
| Column | Type | Description |
|--------|------|-------------|
| asset_id | FK → assets PK | |
| phone_number | VARCHAR(30) | เบอร์ SIM |
| imei | VARCHAR(20) | IMEI |
| sim_expiry | DATE | วันหมด SIM |
| sim_type | VARCHAR(50) | 'Postpay SIM', 'Prepaid' |
| sim_package | TEXT | รายละเอียดแพ็กเกจ |
| company_owned | BOOLEAN | ของบริษัทหรือส่วนตัว |
| register_org | VARCHAR(100) | ลงทะเบียนในนาม |
| software_version | VARCHAR(100) | เวอร์ชัน OS |
| mdm_enrolled | BOOLEAN | ลงทะเบียน MDM แล้ว |

### 10. `asset_network_details` — รายละเอียด Network (10, 11, 13)
| Column | Type | Description |
|--------|------|-------------|
| asset_id | FK → assets PK | |
| ip_address | INET | IP Address |
| port | INT | Port number |
| label | VARCHAR(50) | 'A301', '111-FL1-01' |
| device_number | INT | เลขอุปกรณ์ (Access Control) |
| sim_number | VARCHAR(30) | เบอร์ SIM (Router 4G) |
| sim_renewal_date | DATE | วันต่อ SIM |

### 11. `asset_phone_details` — โทรศัพท์ตั้งโต๊ะ (06)
| Column | Type | Description |
|--------|------|-------------|
| asset_id | FK → assets PK | |
| phone_number | VARCHAR(50) | '(02-199-2111) 110', '111' |

### 12. `asset_tv_details` — โทรทัศน์ (08)
| Column | Type | Description |
|--------|------|-------------|
| asset_id | FK → assets PK | |
| size_inch | INT | ขนาดหน้าจอ (นิ้ว) |
| location_desc | VARCHAR(200) | 'MD Room (115)', 'Canteen (115)' |

### 13. `asset_printer_details` — เครื่องพิมพ์ (14)
| Column | Type | Description |
|--------|------|-------------|
| asset_id | FK → assets PK | |
| printer_type | VARCHAR(100) | 'Office Laser', 'Label Printer', 'Paper Shredder' |
| toner_cartridges | VARCHAR(200) | รุ่นหมึก |

### 14. `software_licenses` — Software License (15)
| Column | Type | Description |
|--------|------|-------------|
| id | SERIAL PK | |
| asset_id | VARCHAR(20) UNIQUE | asset_id ของ license |
| software_name | VARCHAR(200) | ชื่อซอฟต์แวร์ |
| license_type | VARCHAR(100) | ประเภท |
| license_key | TEXT | 🔒 Key (encrypted) |
| department_id | FK → departments | แผนกที่ใช้ |
| assigned_asset | FK → assets | ติดกับเครื่องไหน |
| expiry_date | DATE | วันหมดอายุ |

---

### 15. `asset_movements` — ประวัติการเคลื่อนไหว ⭐
| Column | Type | Description |
|--------|------|-------------|
| id | SERIAL PK | |
| asset_id | FK → assets | อุปกรณ์ |
| movement_type | ENUM | `receive` \| `assign` \| `return` \| `repair_out` \| `repair_in` \| `retire` \| `transfer` \| `lost` |
| from_employee | FK → employees | จาก (ถ้ามี) |
| to_employee | FK → employees | ไปยัง (ถ้ามี) |
| from_department | FK → departments | แผนกต้นทาง |
| to_department | FK → departments | แผนกปลายทาง |
| from_location | VARCHAR(100) | สถานที่ต้นทาง |
| to_location | VARCHAR(100) | สถานที่ปลายทาง |
| movement_date | DATE | วันที่ดำเนินการ |
| performed_by | FK → employees | IT ที่ดำเนินการ |
| document_no | VARCHAR(50) | เลขที่เอกสาร |
| notes | TEXT | หมายเหตุ |

### 16. `asset_inspections` — การตรวจสอบประจำปี
| Column | Type | Description |
|--------|------|-------------|
| id | SERIAL PK | |
| asset_id | FK → assets | |
| fiscal_year | INT | ปีงบประมาณ เช่น 2567, 2568 |
| inspection_date | DATE | วันที่ตรวจ |
| inspected_by | FK → employees | ผู้ตรวจ |
| result | VARCHAR(20) | 'pass', 'fail', 'na' |
| notes | TEXT | |
| UNIQUE | (asset_id, fiscal_year) | ตรวจได้ 1 ครั้งต่อปีต่อเครื่อง |

### 17. `alert_notifications` — การแจ้งเตือน
| Column | Type | Description |
|--------|------|-------------|
| id | SERIAL PK | |
| alert_type | ENUM | `warranty_expiry` \| `ups_battery` \| `sim_expiry` \| `license_expiry` |
| asset_id | FK → assets | |
| alert_date | DATE | วันที่ต้องแจ้งเตือน |
| expiry_date | DATE | วันหมดอายุจริง |
| days_before | INT | 30, 60, 90 วัน |
| is_sent | BOOLEAN | ส่งแล้วหรือยัง |

---

## Design Decisions

### ทำไมใช้ 1 ตาราง `assets` + Detail tables?
- อุปกรณ์ทุกประเภทมี field ร่วมกัน (asset_id, brand, serial, warranty, status, assigned_to)
- แต่ละประเภทมี field เฉพาะที่ไม่ overlap → แยกเป็น detail table แทนการทำ nullable columns จำนวนมาก
- Query ทั่วไป (รายการทรัพย์สินทั้งหมด, สถานะ, ใครถือ) ทำบน `assets` ได้เลย
- Query เฉพาะประเภท JOIN กับ detail table

### Sensitive Fields
fields ที่ระบุ 🔒 ต้องเข้ารหัสด้วย AES-256 ก่อน insert และ decrypt ตอน read
แนะนำให้ทำที่ Application Layer ไม่ใช่ Database Layer เพื่อควบคุม access ได้ดีกว่า

### Asset ID Format
```
SSCCNNNN
11  00  1005  →  อาคาร 115, Computer, ลำดับที่ 1005
```
ควรสร้าง function/sequence แยกต่างหากสำหรับ generate asset_id ใหม่

### Status Flow
```
[รับเข้า] → spare
spare → [จ่ายออก] → active
active → [รับคืน] → spare
active → [ส่งซ่อม] → repair
repair → [ซ่อมเสร็จ] → spare / active
spare/active → [ตัดจำหน่าย] → retired
active → [สูญหาย] → lost
```
