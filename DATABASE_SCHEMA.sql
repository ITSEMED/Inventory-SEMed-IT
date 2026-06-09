-- =============================================================
-- SEMed IT Inventory System — Database Schema
-- Based on: FM-IT-18 ทะเบียนอุปกรณ์สารสนเทศ 2568-2569.xlsx
-- =============================================================

-- =============================================================
-- SECTION 1: LOOKUP / REFERENCE TABLES
-- =============================================================

CREATE TABLE sites (
    id          SERIAL PRIMARY KEY,
    code        VARCHAR(10)  NOT NULL UNIQUE,  -- '111', '115', '123'
    name        VARCHAR(100) NOT NULL,
    address     TEXT,
    created_at  TIMESTAMP DEFAULT NOW()
);

CREATE TABLE departments (
    id          SERIAL PRIMARY KEY,
    code        VARCHAR(10)  NOT NULL UNIQUE,  -- '10xx', '21xx', etc.
    name        VARCHAR(100) NOT NULL,
    site_id     INT REFERENCES sites(id),
    created_at  TIMESTAMP DEFAULT NOW()
);

CREATE TABLE employees (
    id              SERIAL PRIMARY KEY,
    employee_code   VARCHAR(20) UNIQUE,
    full_name       VARCHAR(100) NOT NULL,
    email           VARCHAR(100) UNIQUE,
    department_id   INT REFERENCES departments(id),
    is_active       BOOLEAN DEFAULT TRUE,
    created_at      TIMESTAMP DEFAULT NOW(),
    updated_at      TIMESTAMP DEFAULT NOW()
);

CREATE TABLE vendors (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(200) NOT NULL,
    contact     VARCHAR(100),
    phone       VARCHAR(50),
    website     VARCHAR(200),
    remark      TEXT,
    created_at  TIMESTAMP DEFAULT NOW()
);

CREATE TABLE asset_categories (
    id          SERIAL PRIMARY KEY,
    code        VARCHAR(5)   NOT NULL UNIQUE,  -- '01', '02', ... '15'
    name_en     VARCHAR(100) NOT NULL,         -- 'COMPUTER'
    name_th     VARCHAR(100) NOT NULL,         -- 'เครื่องคอมพิวเตอร์'
    created_at  TIMESTAMP DEFAULT NOW()
);

-- =============================================================
-- SECTION 2: CORE ASSET TABLE
-- =============================================================

CREATE TYPE asset_status AS ENUM (
    'active',    -- ใช้งานอยู่
    'spare',     -- สำรอง / รอจ่าย
    'repair',    -- ส่งซ่อม
    'retired',   -- ชำรุด / ยกเลิก
    'lost'       -- สูญหาย
);

CREATE TABLE assets (
    id              SERIAL PRIMARY KEY,
    asset_id        VARCHAR(20) NOT NULL UNIQUE,  -- '11001005' (SSCCNNNN)
    asset_code      VARCHAR(50),                   -- label/tag ติดเครื่อง
    category_id     INT NOT NULL REFERENCES asset_categories(id),
    device_name     VARCHAR(100),                  -- 'PC-10-01', 'NB-10-05'
    brand           VARCHAR(100),
    series          VARCHAR(100),                  -- model/series
    serial_no       VARCHAR(100),
    department_id   INT REFERENCES departments(id),
    location        VARCHAR(100),                  -- ห้อง/ชั้น เช่น '115/3'
    site_id         INT REFERENCES sites(id),
    assigned_to     INT REFERENCES employees(id),  -- ผู้ใช้งานปัจจุบัน
    assigned_date   DATE,
    date_added      DATE,                          -- วันที่รับเข้า
    purchase_price  NUMERIC(12, 2),
    vendor_id       INT REFERENCES vendors(id),
    warranty_end    DATE,
    warranty_advice TEXT,                          -- note เช่น 'By Advice EXP 25/6/2027'
    status          asset_status NOT NULL DEFAULT 'spare',
    remark          TEXT,
    created_at      TIMESTAMP DEFAULT NOW(),
    updated_at      TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_assets_category   ON assets(category_id);
CREATE INDEX idx_assets_department ON assets(department_id);
CREATE INDEX idx_assets_status     ON assets(status);
CREATE INDEX idx_assets_assigned   ON assets(assigned_to);
CREATE INDEX idx_assets_warranty   ON assets(warranty_end);

-- =============================================================
-- SECTION 3: COMPUTER SPECS (01-COMPUTER)
-- =============================================================

CREATE TYPE os_license_type AS ENUM (
    'OEM', 'FPP', 'HOME', 'HOME_OEM', 'PRO', 'VOLUME',
    'LINUX', 'NONE'
);

CREATE TABLE asset_computer_specs (
    asset_id        INT PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,

    -- Hardware
    device_type     VARCHAR(20),   -- 'PC', 'Notebook', 'AIO', 'Mini PC', 'SERVER'
    cpu             VARCHAR(200),
    ram             VARCHAR(100),
    vga             VARCHAR(200),
    monitor_info    VARCHAR(200),  -- เช่น '23.8 นิ้ว Samsung LF24T450FQEXXT (x2)'

    -- Windows License
    os_license_type os_license_type,
    os_genuine      BOOLEAN DEFAULT FALSE,
    os_product_key  TEXT,          -- encrypted AES-256
    ms_product_key  TEXT,          -- encrypted AES-256

    -- EDR / Security
    edr_installed   BOOLEAN DEFAULT FALSE,

    -- Remote Access (encrypted)
    anydesk_id      VARCHAR(100),
    anydesk_pass    TEXT,          -- encrypted
    ubuntu_id       VARCHAR(100),
    ubuntu_pass     TEXT,          -- encrypted
    om_id           VARCHAR(100),
    om_pass         TEXT,          -- encrypted

    -- UPS link
    ups_asset_id    INT REFERENCES assets(id),
    ups_battery_exp DATE,

    -- Annual Inspection
    inspection_2567 VARCHAR(50),   -- ผ่าน / ไม่ผ่าน / N/A
    inspection_2568 VARCHAR(50),

    -- AnyDesk ID (OM)
    etc_note        TEXT
);

-- =============================================================
-- SECTION 4: UPS DETAILS (05-UPS)
-- =============================================================

CREATE TABLE asset_ups_details (
    asset_id                    INT PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
    ups_type                    VARCHAR(100),   -- '800VA Line Interactive', 'T-1500 V2'
    battery_serial_no           VARCHAR(100),
    battery_replacement_count   INT DEFAULT 0,
    last_battery_change_date    DATE,
    next_battery_change_date    DATE            -- auto: last_change + 2 years
);

-- =============================================================
-- SECTION 5: MOBILE / TABLET DETAILS (07-TABLET, 09-MOBILE PHONE)
-- =============================================================

CREATE TABLE asset_mobile_details (
    asset_id            INT PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
    phone_number        VARCHAR(30),
    imei                VARCHAR(20),
    sim_expiry          DATE,
    sim_type            VARCHAR(50),    -- 'Postpay SIM', 'Prepaid'
    sim_package         TEXT,           -- รายละเอียดแพ็กเกจ
    company_owned       BOOLEAN DEFAULT TRUE,
    register_org        VARCHAR(100),   -- ลงทะเบียนในนามองค์กร
    software_version    VARCHAR(100),
    mdm_enrolled        BOOLEAN DEFAULT FALSE,
    number_label        VARCHAR(10)     -- หมายเลข 01, 02, ...
);

-- =============================================================
-- SECTION 6: NETWORK DEVICE DETAILS (10-ACCESS CONTROL, 11-AP, 13-NETWORK)
-- =============================================================

CREATE TABLE asset_network_details (
    asset_id        INT PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
    ip_address      INET,
    port            INT,
    label           VARCHAR(50),        -- 'A301', '111-FL1-01'
    device_number   INT,                -- เลขอุปกรณ์ในระบบ (Access Control)
    sim_number      VARCHAR(30),        -- สำหรับ Router 4G
    sim_renewal_date DATE
);

-- =============================================================
-- SECTION 7: DESK PHONE DETAILS (06-PHONE)
-- =============================================================

CREATE TABLE asset_phone_details (
    asset_id        INT PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
    phone_number    VARCHAR(50)    -- '(02-199-2111) 110', '111', etc.
);

-- =============================================================
-- SECTION 8: TV DETAILS (08-TV)
-- =============================================================

CREATE TABLE asset_tv_details (
    asset_id        INT PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
    size_inch       INT,
    location_desc   VARCHAR(200)   -- 'MD Room (115)', 'Canteen (115)'
);

-- =============================================================
-- SECTION 9: PRINTER DETAILS (14-PRINTER)
-- =============================================================

CREATE TABLE asset_printer_details (
    asset_id            INT PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
    printer_type        VARCHAR(100),   -- 'Office Laser', 'Label Printer', 'Paper Shredder'
    toner_cartridges    VARCHAR(200)    -- รุ่นหมึกที่ใช้
);

-- =============================================================
-- SECTION 10: SOFTWARE LICENSE (15-SOFTWARE)
-- =============================================================

CREATE TABLE software_licenses (
    id              SERIAL PRIMARY KEY,
    asset_id        VARCHAR(20) UNIQUE,    -- asset_id ของ license นั้น
    software_name   VARCHAR(200),
    license_type    VARCHAR(100),
    license_key     TEXT,                  -- encrypted
    department_id   INT REFERENCES departments(id),
    assigned_asset  INT REFERENCES assets(id),  -- ติดอยู่กับเครื่องไหน
    expiry_date     DATE,
    created_at      TIMESTAMP DEFAULT NOW()
);

-- =============================================================
-- SECTION 11: MOVEMENT HISTORY (ประวัติการเคลื่อนไหว)
-- =============================================================

CREATE TYPE movement_type AS ENUM (
    'receive',      -- รับเข้า / ซื้อเข้ามา
    'assign',       -- จ่ายออก / มอบหมายให้พนักงาน
    'return',       -- รับคืน
    'repair_out',   -- ส่งซ่อม
    'repair_in',    -- รับคืนจากซ่อม
    'retire',       -- ตัดจำหน่าย
    'transfer',     -- โอนย้ายแผนก/สถานที่
    'lost'          -- แจ้งสูญหาย
);

CREATE TABLE asset_movements (
    id              SERIAL PRIMARY KEY,
    asset_id        INT NOT NULL REFERENCES assets(id),
    movement_type   movement_type NOT NULL,
    from_employee   INT REFERENCES employees(id),
    to_employee     INT REFERENCES employees(id),
    from_department INT REFERENCES departments(id),
    to_department   INT REFERENCES departments(id),
    from_location   VARCHAR(100),
    to_location     VARCHAR(100),
    movement_date   DATE NOT NULL DEFAULT CURRENT_DATE,
    performed_by    INT REFERENCES employees(id),  -- IT ที่ดำเนินการ
    document_no     VARCHAR(50),                   -- เลขที่เอกสาร
    notes           TEXT,
    created_at      TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_movements_asset    ON asset_movements(asset_id);
CREATE INDEX idx_movements_date     ON asset_movements(movement_date);
CREATE INDEX idx_movements_type     ON asset_movements(movement_type);

-- =============================================================
-- SECTION 12: ANNUAL INSPECTION (การตรวจสอบประจำปี)
-- =============================================================

CREATE TABLE asset_inspections (
    id              SERIAL PRIMARY KEY,
    asset_id        INT NOT NULL REFERENCES assets(id),
    fiscal_year     INT NOT NULL,           -- ปีงบประมาณ เช่น 2567, 2568
    inspection_date DATE,
    inspected_by    INT REFERENCES employees(id),
    result          VARCHAR(20),            -- 'pass', 'fail', 'na'
    notes           TEXT,
    created_at      TIMESTAMP DEFAULT NOW(),
    UNIQUE (asset_id, fiscal_year)
);

-- =============================================================
-- SECTION 13: WARRANTY ALERTS (การแจ้งเตือน)
-- =============================================================

CREATE TYPE alert_type AS ENUM (
    'warranty_expiry',
    'ups_battery',
    'sim_expiry',
    'license_expiry'
);

CREATE TABLE alert_notifications (
    id              SERIAL PRIMARY KEY,
    alert_type      alert_type NOT NULL,
    asset_id        INT NOT NULL REFERENCES assets(id),
    alert_date      DATE NOT NULL,          -- วันที่ต้องแจ้งเตือน
    expiry_date     DATE NOT NULL,          -- วันที่หมดอายุจริง
    days_before     INT NOT NULL,           -- แจ้งก่อนกี่วัน (30/60/90)
    is_sent         BOOLEAN DEFAULT FALSE,
    sent_at         TIMESTAMP,
    created_at      TIMESTAMP DEFAULT NOW()
);

-- =============================================================
-- SECTION 14: SEED DATA — Categories
-- =============================================================

INSERT INTO asset_categories (code, name_en, name_th) VALUES
('01', 'COMPUTER',        'เครื่องคอมพิวเตอร์'),
('02', 'MONITOR',         'จอมอนิเตอร์'),
('03', 'KEYBOARD_MOUSE',  'คีย์บอร์ด / เมาส์'),
('04', 'ACCESSORIES',     'อุปกรณ์เสริม'),
('05', 'UPS',             'เครื่องสำรองไฟ'),
('06', 'PHONE',           'โทรศัพท์ตั้งโต๊ะ'),
('07', 'TABLET',          'แท็บเล็ต'),
('08', 'TV',              'โทรทัศน์'),
('09', 'MOBILE_PHONE',    'โทรศัพท์มือถือ'),
('10', 'ACCESS_CONTROL',  'ระบบควบคุมการเข้าออก'),
('11', 'ACCESS_POINT',    'Access Point Wifi'),
('12', 'CCTV',            'กล้องวงจรปิด'),
('13', 'NETWORK_ITEM',    'อุปกรณ์เครือข่าย'),
('14', 'PRINTER',         'เครื่องพิมพ์'),
('15', 'SOFTWARE',        'Software License');

-- =============================================================
-- SECTION 15: SEED DATA — Sites
-- =============================================================

INSERT INTO sites (code, name) VALUES
('111', 'อาคาร 111'),
('115', 'อาคาร 115'),
('123', 'อาคาร 123');

-- =============================================================
-- SECTION 16: SEED DATA — Departments
-- =============================================================

INSERT INTO departments (code, name) VALUES
('10xx', 'สารสนเทศ'),
('11xx', 'ทรัพยากรบุคคลและธุรการ'),
('12xx', 'ศึกษาอบรมและกิจกรรมองค์กร'),
('13xx', 'แผนงาน'),
('14xx', 'ตรวจสอบและประกันคุณภาพ'),
('15xx', 'ISO'),
('21xx', 'บัญชี'),
('22xx', 'จัดซื้อ'),
('30xx', 'วิสัญญีแพทย์'),
('31xx', 'เภสัชกรรม'),
('32xx', 'แพทย์'),
('33xx', 'พยาบาล'),
('40xx', 'การตลาด'),
('50xx', 'เทคโนโลยีสารสนเทศ'),
('60xx', 'กายภาพบำบัดและกีฬาเวชศาสตร์'),
('70xx', 'ส่งเสริมสุขภาพ'),
('80xx', 'หน่วยแพทย์เฉพาะทาง'),
('81xx', 'ฝ่ายการพยาบาล'),
('90xx', 'งานอำนวยการและซ่อมบำรุง'),
('91xx', 'คลังสินค้า'),
('92xx', 'นักวิชาการสาธารณสุข');
