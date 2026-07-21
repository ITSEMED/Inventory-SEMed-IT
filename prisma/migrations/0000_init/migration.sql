-- CreateEnum
CREATE TYPE "AssetStatus" AS ENUM ('active', 'spare', 'repair', 'retired', 'lost');

-- CreateEnum
CREATE TYPE "OsLicenseType" AS ENUM ('OEM', 'FPP', 'HOME', 'HOME_OEM', 'PRO', 'VOLUME', 'LINUX', 'NONE');

-- CreateEnum
CREATE TYPE "MovementType" AS ENUM ('receive', 'assign', 'return', 'repair_out', 'repair_in', 'retire', 'transfer', 'lost');

-- CreateEnum
CREATE TYPE "AlertType" AS ENUM ('warranty_expiry', 'ups_battery', 'sim_expiry', 'license_expiry', 'low_stock');

-- CreateEnum
CREATE TYPE "RequestPriority" AS ENUM ('low', 'medium', 'high');

-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('new', 'reviewing', 'converted', 'closed');

-- CreateEnum
CREATE TYPE "PmDeviceType" AS ENUM ('computer', 'printer', 'network', 'cctv', 'server', 'custom');

-- CreateEnum
CREATE TYPE "PmStatus" AS ENUM ('pending', 'in_progress', 'done');

-- CreateEnum
CREATE TYPE "ComponentType" AS ENUM ('cpu', 'ram', 'storage', 'gpu', 'motherboard', 'psu', 'case_chassis', 'cooler', 'monitor', 'other');

-- CreateEnum
CREATE TYPE "ComponentStatus" AS ENUM ('active', 'removed');

-- CreateEnum
CREATE TYPE "StockTxnType" AS ENUM ('receive', 'issue', 'return', 'adjust');

-- CreateEnum
CREATE TYPE "StockIssueType" AS ENUM ('customer', 'internal');

-- CreateEnum
CREATE TYPE "RepairType" AS ENUM ('repair', 'claim');

-- CreateEnum
CREATE TYPE "RepairStatus" AS ENUM ('open', 'in_progress', 'returned', 'cancelled');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('create', 'update', 'delete', 'view');

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('admin', 'staff', 'viewer');

-- CreateEnum
CREATE TYPE "LicenseKeyStatus" AS ENUM ('available', 'assigned');

-- CreateTable
CREATE TABLE "sites" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(10) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "address" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "shape" TEXT,
    "building_w" DOUBLE PRECISION,
    "building_h" DOUBLE PRECISION,
    "campus_x" DOUBLE PRECISION,
    "campus_z" DOUBLE PRECISION,
    "default_floors" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "departments" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(10) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "site_id" INTEGER,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "departments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employees" (
    "id" SERIAL NOT NULL,
    "employee_code" VARCHAR(20),
    "full_name" VARCHAR(100) NOT NULL,
    "email" VARCHAR(100),
    "phone" VARCHAR(30),
    "job_title" VARCHAR(120),
    "photo_path" TEXT,
    "department_id" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendors" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "contact" VARCHAR(100),
    "phone" VARCHAR(50),
    "website" VARCHAR(200),
    "remark" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vendors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_categories" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(5) NOT NULL,
    "name_en" VARCHAR(100) NOT NULL,
    "name_th" VARCHAR(100) NOT NULL,

    CONSTRAINT "asset_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assets" (
    "id" SERIAL NOT NULL,
    "asset_id" VARCHAR(20) NOT NULL,
    "asset_code" VARCHAR(50),
    "category_id" INTEGER NOT NULL,
    "item_type" VARCHAR(50),
    "device_name" VARCHAR(100),
    "brand" VARCHAR(100),
    "series" VARCHAR(100),
    "serial_no" VARCHAR(100),
    "department_id" INTEGER,
    "location" VARCHAR(100),
    "site_id" INTEGER,
    "assigned_to" INTEGER,
    "assigned_date" DATE,
    "date_added" DATE,
    "purchase_price" DECIMAL(12,2),
    "vendor_id" INTEGER,
    "warranty_end" DATE,
    "warranty_advice" TEXT,
    "status" "AssetStatus" NOT NULL DEFAULT 'spare',
    "remark" TEXT,
    "screen_size" VARCHAR(50),
    "image_url" TEXT,
    "parent_asset_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_computer_specs" (
    "asset_id" INTEGER NOT NULL,
    "device_type" VARCHAR(20),
    "cpu" VARCHAR(200),
    "ram" VARCHAR(100),
    "vga" VARCHAR(200),
    "monitor_info" VARCHAR(200),
    "os_license_type" "OsLicenseType",
    "os_genuine" BOOLEAN NOT NULL DEFAULT false,
    "os_product_key" TEXT,
    "ms_product_key" TEXT,
    "edr_installed" BOOLEAN NOT NULL DEFAULT false,
    "anydesk_id" VARCHAR(100),
    "anydesk_pass" TEXT,
    "ubuntu_id" VARCHAR(100),
    "ubuntu_pass" TEXT,
    "om_id" VARCHAR(100),
    "om_pass" TEXT,
    "ups_asset_id" INTEGER,
    "ups_battery_exp" DATE,
    "inspection_2567" VARCHAR(50),
    "inspection_2568" VARCHAR(50),
    "etc_note" TEXT,

    CONSTRAINT "asset_computer_specs_pkey" PRIMARY KEY ("asset_id")
);

-- CreateTable
CREATE TABLE "asset_ups_details" (
    "asset_id" INTEGER NOT NULL,
    "ups_type" VARCHAR(100),
    "battery_serial_no" VARCHAR(100),
    "battery_replacement_count" INTEGER NOT NULL DEFAULT 0,
    "last_battery_change_date" DATE,
    "next_battery_change_date" DATE,

    CONSTRAINT "asset_ups_details_pkey" PRIMARY KEY ("asset_id")
);

-- CreateTable
CREATE TABLE "ups_battery_replacements" (
    "id" SERIAL NOT NULL,
    "asset_id" INTEGER NOT NULL,
    "replaced_date" DATE NOT NULL,
    "battery_brand" VARCHAR(100),
    "battery_serial_no" VARCHAR(100),
    "price" DECIMAL(12,2),
    "vendor_id" INTEGER,
    "performed_by" INTEGER,
    "next_due_date" DATE,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ups_battery_replacements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_components" (
    "id" SERIAL NOT NULL,
    "asset_id" INTEGER NOT NULL,
    "component_type" "ComponentType" NOT NULL,
    "brand" VARCHAR(100),
    "model" VARCHAR(150),
    "serial_no" VARCHAR(100),
    "spec" VARCHAR(200),
    "purchase_date" DATE,
    "warranty_end" DATE,
    "warranty_advice" TEXT,
    "price" DECIMAL(12,2),
    "vendor_id" INTEGER,
    "status" "ComponentStatus" NOT NULL DEFAULT 'active',
    "installed_date" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_date" DATE,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "asset_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_mobile_details" (
    "asset_id" INTEGER NOT NULL,
    "phone_number" VARCHAR(30),
    "imei" VARCHAR(20),
    "sim_expiry" DATE,
    "sim_type" VARCHAR(50),
    "sim_package" TEXT,
    "company_owned" BOOLEAN NOT NULL DEFAULT true,
    "sim_package_price" DECIMAL(12,2),
    "sim_billing_cycle" VARCHAR(20),
    "register_org" VARCHAR(100),
    "software_version" VARCHAR(100),
    "mdm_enrolled" BOOLEAN NOT NULL DEFAULT false,
    "number_label" VARCHAR(10),

    CONSTRAINT "asset_mobile_details_pkey" PRIMARY KEY ("asset_id")
);

-- CreateTable
CREATE TABLE "asset_network_details" (
    "asset_id" INTEGER NOT NULL,
    "ip_address" VARCHAR(45),
    "port" INTEGER,
    "label" VARCHAR(50),
    "device_number" INTEGER,
    "sim_number" VARCHAR(30),
    "sim_renewal_date" DATE,
    "public_ip" VARCHAR(45),
    "dhcp_range" VARCHAR(80),
    "mac_address" VARCHAR(30),
    "firmware_version" VARCHAR(60),
    "login_user" VARCHAR(60),
    "login_pass_enc" TEXT,
    "hikconnect_pass_enc" TEXT,
    "isp_provider" VARCHAR(60),
    "isp_package" VARCHAR(120),
    "isp_monthly_price" DECIMAL(10,2),
    "isp_contract_months" INTEGER,
    "isp_contract_end" DATE,
    "isp_speed_down" VARCHAR(30),
    "isp_speed_up" VARCHAR(30),

    CONSTRAINT "asset_network_details_pkey" PRIMARY KEY ("asset_id")
);

-- CreateTable
CREATE TABLE "asset_phone_details" (
    "asset_id" INTEGER NOT NULL,
    "phone_number" VARCHAR(50),

    CONSTRAINT "asset_phone_details_pkey" PRIMARY KEY ("asset_id")
);

-- CreateTable
CREATE TABLE "asset_tv_details" (
    "asset_id" INTEGER NOT NULL,
    "size_inch" INTEGER,
    "location_desc" VARCHAR(200),

    CONSTRAINT "asset_tv_details_pkey" PRIMARY KEY ("asset_id")
);

-- CreateTable
CREATE TABLE "asset_printer_details" (
    "asset_id" INTEGER NOT NULL,
    "printer_type" VARCHAR(100),
    "toner_cartridges" VARCHAR(200),

    CONSTRAINT "asset_printer_details_pkey" PRIMARY KEY ("asset_id")
);

-- CreateTable
CREATE TABLE "asset_movements" (
    "id" SERIAL NOT NULL,
    "asset_id" INTEGER NOT NULL,
    "movement_type" "MovementType" NOT NULL,
    "from_employee" INTEGER,
    "to_employee" INTEGER,
    "from_department" INTEGER,
    "to_department" INTEGER,
    "from_location" VARCHAR(100),
    "to_location" VARCHAR(100),
    "movement_date" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recipient_name" VARCHAR(120),
    "performed_by" INTEGER,
    "performed_by_email" VARCHAR(120),
    "document_no" VARCHAR(50),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asset_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "repair_tickets" (
    "id" SERIAL NOT NULL,
    "ticket_no" VARCHAR(30) NOT NULL,
    "asset_id" INTEGER NOT NULL,
    "type" "RepairType" NOT NULL DEFAULT 'repair',
    "status" "RepairStatus" NOT NULL DEFAULT 'open',
    "vendor_id" INTEGER,
    "vendor_name" VARCHAR(200),
    "symptom" TEXT,
    "resolution" TEXT,
    "cost" DECIMAL(12,2),
    "claim_ref" VARCHAR(100),
    "claim_outcome" VARCHAR(20),
    "replacement_serial" VARCHAR(100),
    "asset_component_id" INTEGER,
    "sent_date" DATE,
    "expected_return" DATE,
    "returned_date" DATE,
    "received_by" VARCHAR(100),
    "created_by_email" VARCHAR(120),
    "technician_name" VARCHAR(100),
    "technician_signature" TEXT,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "repair_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "repair_attachments" (
    "id" SERIAL NOT NULL,
    "repair_ticket_id" INTEGER NOT NULL,
    "file_path" TEXT NOT NULL,
    "file_name" VARCHAR(200),
    "content_type" VARCHAR(100),
    "kind" VARCHAR(30),
    "uploaded_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "repair_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_attachments" (
    "id" SERIAL NOT NULL,
    "asset_id" INTEGER NOT NULL,
    "file_path" TEXT NOT NULL,
    "file_name" VARCHAR(200),
    "content_type" VARCHAR(100),
    "kind" VARCHAR(30),
    "uploaded_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asset_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "role" "UserRole" NOT NULL,
    "capability" VARCHAR(40) NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role","capability")
);

-- CreateTable
CREATE TABLE "repair_requests" (
    "id" SERIAL NOT NULL,
    "request_no" VARCHAR(30) NOT NULL,
    "reporter_name" VARCHAR(100) NOT NULL,
    "reporter_phone" VARCHAR(30),
    "department_id" INTEGER,
    "problem_types" TEXT[],
    "description" TEXT NOT NULL,
    "incident_date" DATE,
    "location" VARCHAR(200) NOT NULL,
    "priority" "RequestPriority" NOT NULL DEFAULT 'medium',
    "status" "RequestStatus" NOT NULL DEFAULT 'new',
    "converted_ticket_id" INTEGER,
    "ip_address" VARCHAR(45),
    "rating" INTEGER,
    "rating_comment" TEXT,
    "rated_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "repair_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_users" (
    "id" SERIAL NOT NULL,
    "email" VARCHAR(120) NOT NULL,
    "full_name" VARCHAR(100),
    "first_name" VARCHAR(60),
    "last_name" VARCHAR(60),
    "job_title" VARCHAR(120),
    "phone" VARCHAR(30),
    "photo_path" TEXT,
    "role" "UserRole" NOT NULL DEFAULT 'staff',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" SERIAL NOT NULL,
    "entity" VARCHAR(40) NOT NULL,
    "entity_id" INTEGER,
    "entity_ref" VARCHAR(60),
    "action" "AuditAction" NOT NULL,
    "summary" TEXT,
    "by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movement_attachments" (
    "id" SERIAL NOT NULL,
    "movement_id" INTEGER NOT NULL,
    "file_path" TEXT NOT NULL,
    "file_name" VARCHAR(200),
    "content_type" VARCHAR(100),
    "kind" VARCHAR(30),
    "uploaded_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movement_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_inspections" (
    "id" SERIAL NOT NULL,
    "asset_id" INTEGER NOT NULL,
    "fiscal_year" INTEGER NOT NULL,
    "inspection_date" DATE,
    "inspected_by" INTEGER,
    "result" VARCHAR(20),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asset_inspections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pm_schedules" (
    "id" SERIAL NOT NULL,
    "pm_no" VARCHAR(30) NOT NULL,
    "device_type" "PmDeviceType" NOT NULL,
    "asset_id" INTEGER,
    "device_name" VARCHAR(150) NOT NULL,
    "location" VARCHAR(200),
    "assigned_to" INTEGER,
    "due_date" DATE NOT NULL,
    "completed_date" DATE,
    "status" "PmStatus" NOT NULL DEFAULT 'pending',
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pm_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pm_checklist_items" (
    "id" SERIAL NOT NULL,
    "schedule_id" INTEGER NOT NULL,
    "label" VARCHAR(200) NOT NULL,
    "checked" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "pm_checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alert_notifications" (
    "id" SERIAL NOT NULL,
    "alert_type" "AlertType" NOT NULL,
    "asset_id" INTEGER,
    "stock_item_id" INTEGER,
    "alert_date" DATE NOT NULL,
    "expiry_date" DATE,
    "days_before" INTEGER NOT NULL,
    "is_sent" BOOLEAN NOT NULL DEFAULT false,
    "sent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alert_notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "software_licenses" (
    "id" SERIAL NOT NULL,
    "asset_id" VARCHAR(20),
    "software_name" VARCHAR(200),
    "license_type" VARCHAR(100),
    "license_key" TEXT,
    "total_seats" INTEGER,
    "publisher" VARCHAR(100),
    "version" VARCHAR(50),
    "logo_url" TEXT,
    "vendor_name" VARCHAR(200),
    "vendor_contact" VARCHAR(120),
    "department_id" INTEGER,
    "assigned_asset" INTEGER,
    "expiry_date" DATE,
    "purchase_date" DATE,
    "purchase_price" DECIMAL(12,2),
    "notes" TEXT,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "software_licenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "license_keys" (
    "id" SERIAL NOT NULL,
    "license_id" INTEGER NOT NULL,
    "key_enc" TEXT NOT NULL,
    "key_masked" VARCHAR(40),
    "status" "LicenseKeyStatus" NOT NULL DEFAULT 'available',
    "asset_db_id" INTEGER,
    "assigned_at" TIMESTAMP(3),
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "license_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "license_installations" (
    "id" SERIAL NOT NULL,
    "license_id" INTEGER NOT NULL,
    "asset_db_id" INTEGER NOT NULL,
    "installed_at" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "installed_by_email" VARCHAR(120),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "license_installations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_items" (
    "id" SERIAL NOT NULL,
    "sku" VARCHAR(40),
    "name" VARCHAR(200) NOT NULL,
    "brand" VARCHAR(100),
    "model" VARCHAR(100),
    "category_id" INTEGER,
    "unit" VARCHAR(20) NOT NULL DEFAULT 'ชิ้น',
    "on_hand" INTEGER NOT NULL DEFAULT 0,
    "reorder_level" INTEGER NOT NULL DEFAULT 0,
    "location" VARCHAR(100),
    "site_id" INTEGER,
    "unit_price" DECIMAL(12,2),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "can_convert_to_asset" BOOLEAN NOT NULL DEFAULT false,
    "remark" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_transactions" (
    "id" SERIAL NOT NULL,
    "stock_item_id" INTEGER NOT NULL,
    "txn_type" "StockTxnType" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "balance_after" INTEGER NOT NULL,
    "employee_id" INTEGER,
    "recipient_name" VARCHAR(120),
    "department_id" INTEGER,
    "performed_by" INTEGER,
    "performed_by_email" VARCHAR(120),
    "txn_date" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "document_no" VARCHAR(50),
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issue_type" "StockIssueType",
    "recipient_org" VARCHAR(200),
    "data_category" VARCHAR(200),
    "approved_by" INTEGER,
    "approver_name" VARCHAR(120),
    "created_asset_id" INTEGER,
    "site_id" INTEGER,

    CONSTRAINT "stock_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "floor_plans" (
    "id" SERIAL NOT NULL,
    "site_id" INTEGER NOT NULL,
    "floor_no" INTEGER NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "image_url" TEXT NOT NULL,
    "image_w" INTEGER NOT NULL,
    "image_h" INTEGER NOT NULL,
    "label_overrides" JSONB,
    "outline" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "floor_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "floor_rooms" (
    "id" SERIAL NOT NULL,
    "floor_plan_id" INTEGER NOT NULL,
    "x" DOUBLE PRECISION NOT NULL,
    "y" DOUBLE PRECISION NOT NULL,
    "w" DOUBLE PRECISION NOT NULL,
    "h" DOUBLE PRECISION NOT NULL,
    "label" VARCHAR(60),
    "kind" VARCHAR(20),
    "accent" VARCHAR(20),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "floor_rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_placements" (
    "id" SERIAL NOT NULL,
    "floor_plan_id" INTEGER NOT NULL,
    "asset_id" INTEGER NOT NULL,
    "x" DOUBLE PRECISION NOT NULL,
    "y" DOUBLE PRECISION NOT NULL,
    "label" VARCHAR(60),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "device_placements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sites_code_key" ON "sites"("code");

-- CreateIndex
CREATE UNIQUE INDEX "departments_code_key" ON "departments"("code");

-- CreateIndex
CREATE UNIQUE INDEX "employees_employee_code_key" ON "employees"("employee_code");

-- CreateIndex
CREATE UNIQUE INDEX "employees_email_key" ON "employees"("email");

-- CreateIndex
CREATE UNIQUE INDEX "asset_categories_code_key" ON "asset_categories"("code");

-- CreateIndex
CREATE UNIQUE INDEX "assets_asset_id_key" ON "assets"("asset_id");

-- CreateIndex
CREATE INDEX "assets_category_id_idx" ON "assets"("category_id");

-- CreateIndex
CREATE INDEX "assets_department_id_idx" ON "assets"("department_id");

-- CreateIndex
CREATE INDEX "assets_status_idx" ON "assets"("status");

-- CreateIndex
CREATE INDEX "assets_assigned_to_idx" ON "assets"("assigned_to");

-- CreateIndex
CREATE INDEX "assets_warranty_end_idx" ON "assets"("warranty_end");

-- CreateIndex
CREATE INDEX "assets_parent_asset_id_idx" ON "assets"("parent_asset_id");

-- CreateIndex
CREATE INDEX "ups_battery_replacements_asset_id_idx" ON "ups_battery_replacements"("asset_id");

-- CreateIndex
CREATE INDEX "asset_components_asset_id_idx" ON "asset_components"("asset_id");

-- CreateIndex
CREATE INDEX "asset_components_status_idx" ON "asset_components"("status");

-- CreateIndex
CREATE INDEX "asset_movements_asset_id_idx" ON "asset_movements"("asset_id");

-- CreateIndex
CREATE INDEX "asset_movements_movement_date_idx" ON "asset_movements"("movement_date");

-- CreateIndex
CREATE UNIQUE INDEX "repair_tickets_ticket_no_key" ON "repair_tickets"("ticket_no");

-- CreateIndex
CREATE INDEX "repair_tickets_asset_id_idx" ON "repair_tickets"("asset_id");

-- CreateIndex
CREATE INDEX "repair_tickets_status_idx" ON "repair_tickets"("status");

-- CreateIndex
CREATE INDEX "repair_attachments_repair_ticket_id_idx" ON "repair_attachments"("repair_ticket_id");

-- CreateIndex
CREATE INDEX "asset_attachments_asset_id_idx" ON "asset_attachments"("asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "repair_requests_request_no_key" ON "repair_requests"("request_no");

-- CreateIndex
CREATE UNIQUE INDEX "repair_requests_converted_ticket_id_key" ON "repair_requests"("converted_ticket_id");

-- CreateIndex
CREATE INDEX "repair_requests_status_idx" ON "repair_requests"("status");

-- CreateIndex
CREATE INDEX "repair_requests_created_at_idx" ON "repair_requests"("created_at");

-- CreateIndex
CREATE INDEX "repair_requests_ip_address_idx" ON "repair_requests"("ip_address");

-- CreateIndex
CREATE UNIQUE INDEX "app_users_email_key" ON "app_users"("email");

-- CreateIndex
CREATE INDEX "audit_logs_entity_idx" ON "audit_logs"("entity");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- CreateIndex
CREATE INDEX "movement_attachments_movement_id_idx" ON "movement_attachments"("movement_id");

-- CreateIndex
CREATE UNIQUE INDEX "asset_inspections_asset_id_fiscal_year_key" ON "asset_inspections"("asset_id", "fiscal_year");

-- CreateIndex
CREATE UNIQUE INDEX "pm_schedules_pm_no_key" ON "pm_schedules"("pm_no");

-- CreateIndex
CREATE INDEX "pm_schedules_status_idx" ON "pm_schedules"("status");

-- CreateIndex
CREATE INDEX "pm_schedules_due_date_idx" ON "pm_schedules"("due_date");

-- CreateIndex
CREATE INDEX "pm_checklist_items_schedule_id_idx" ON "pm_checklist_items"("schedule_id");

-- CreateIndex
CREATE UNIQUE INDEX "software_licenses_asset_id_key" ON "software_licenses"("asset_id");

-- CreateIndex
CREATE INDEX "license_keys_license_id_idx" ON "license_keys"("license_id");

-- CreateIndex
CREATE INDEX "license_keys_asset_db_id_idx" ON "license_keys"("asset_db_id");

-- CreateIndex
CREATE UNIQUE INDEX "license_installations_license_id_asset_db_id_key" ON "license_installations"("license_id", "asset_db_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_items_sku_key" ON "stock_items"("sku");

-- CreateIndex
CREATE INDEX "stock_items_category_id_idx" ON "stock_items"("category_id");

-- CreateIndex
CREATE INDEX "stock_items_site_id_idx" ON "stock_items"("site_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transactions_created_asset_id_key" ON "stock_transactions"("created_asset_id");

-- CreateIndex
CREATE INDEX "stock_transactions_stock_item_id_idx" ON "stock_transactions"("stock_item_id");

-- CreateIndex
CREATE INDEX "stock_transactions_txn_date_idx" ON "stock_transactions"("txn_date");

-- CreateIndex
CREATE INDEX "floor_plans_site_id_idx" ON "floor_plans"("site_id");

-- CreateIndex
CREATE UNIQUE INDEX "floor_plans_site_id_floor_no_key" ON "floor_plans"("site_id", "floor_no");

-- CreateIndex
CREATE INDEX "floor_rooms_floor_plan_id_idx" ON "floor_rooms"("floor_plan_id");

-- CreateIndex
CREATE INDEX "device_placements_floor_plan_id_idx" ON "device_placements"("floor_plan_id");

-- CreateIndex
CREATE INDEX "device_placements_asset_id_idx" ON "device_placements"("asset_id");

-- AddForeignKey
ALTER TABLE "departments" ADD CONSTRAINT "departments_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "asset_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_assigned_to_fkey" FOREIGN KEY ("assigned_to") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_parent_asset_id_fkey" FOREIGN KEY ("parent_asset_id") REFERENCES "assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_computer_specs" ADD CONSTRAINT "asset_computer_specs_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_ups_details" ADD CONSTRAINT "asset_ups_details_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ups_battery_replacements" ADD CONSTRAINT "ups_battery_replacements_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ups_battery_replacements" ADD CONSTRAINT "ups_battery_replacements_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ups_battery_replacements" ADD CONSTRAINT "ups_battery_replacements_performed_by_fkey" FOREIGN KEY ("performed_by") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_components" ADD CONSTRAINT "asset_components_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_components" ADD CONSTRAINT "asset_components_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_mobile_details" ADD CONSTRAINT "asset_mobile_details_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_network_details" ADD CONSTRAINT "asset_network_details_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_phone_details" ADD CONSTRAINT "asset_phone_details_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_tv_details" ADD CONSTRAINT "asset_tv_details_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_printer_details" ADD CONSTRAINT "asset_printer_details_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_movements" ADD CONSTRAINT "asset_movements_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_movements" ADD CONSTRAINT "asset_movements_from_employee_fkey" FOREIGN KEY ("from_employee") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_movements" ADD CONSTRAINT "asset_movements_to_employee_fkey" FOREIGN KEY ("to_employee") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_movements" ADD CONSTRAINT "asset_movements_from_department_fkey" FOREIGN KEY ("from_department") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_movements" ADD CONSTRAINT "asset_movements_to_department_fkey" FOREIGN KEY ("to_department") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_movements" ADD CONSTRAINT "asset_movements_performed_by_fkey" FOREIGN KEY ("performed_by") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_tickets" ADD CONSTRAINT "repair_tickets_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_tickets" ADD CONSTRAINT "repair_tickets_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_tickets" ADD CONSTRAINT "repair_tickets_asset_component_id_fkey" FOREIGN KEY ("asset_component_id") REFERENCES "asset_components"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_attachments" ADD CONSTRAINT "repair_attachments_repair_ticket_id_fkey" FOREIGN KEY ("repair_ticket_id") REFERENCES "repair_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_attachments" ADD CONSTRAINT "asset_attachments_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_requests" ADD CONSTRAINT "repair_requests_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_requests" ADD CONSTRAINT "repair_requests_converted_ticket_id_fkey" FOREIGN KEY ("converted_ticket_id") REFERENCES "repair_tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movement_attachments" ADD CONSTRAINT "movement_attachments_movement_id_fkey" FOREIGN KEY ("movement_id") REFERENCES "asset_movements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_inspections" ADD CONSTRAINT "asset_inspections_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_inspections" ADD CONSTRAINT "asset_inspections_inspected_by_fkey" FOREIGN KEY ("inspected_by") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pm_schedules" ADD CONSTRAINT "pm_schedules_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pm_schedules" ADD CONSTRAINT "pm_schedules_assigned_to_fkey" FOREIGN KEY ("assigned_to") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pm_checklist_items" ADD CONSTRAINT "pm_checklist_items_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "pm_schedules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alert_notifications" ADD CONSTRAINT "alert_notifications_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alert_notifications" ADD CONSTRAINT "alert_notifications_stock_item_id_fkey" FOREIGN KEY ("stock_item_id") REFERENCES "stock_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "software_licenses" ADD CONSTRAINT "software_licenses_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "license_keys" ADD CONSTRAINT "license_keys_license_id_fkey" FOREIGN KEY ("license_id") REFERENCES "software_licenses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "license_keys" ADD CONSTRAINT "license_keys_asset_db_id_fkey" FOREIGN KEY ("asset_db_id") REFERENCES "assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "license_installations" ADD CONSTRAINT "license_installations_license_id_fkey" FOREIGN KEY ("license_id") REFERENCES "software_licenses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "license_installations" ADD CONSTRAINT "license_installations_asset_db_id_fkey" FOREIGN KEY ("asset_db_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "asset_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transactions" ADD CONSTRAINT "stock_transactions_stock_item_id_fkey" FOREIGN KEY ("stock_item_id") REFERENCES "stock_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transactions" ADD CONSTRAINT "stock_transactions_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transactions" ADD CONSTRAINT "stock_transactions_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transactions" ADD CONSTRAINT "stock_transactions_performed_by_fkey" FOREIGN KEY ("performed_by") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transactions" ADD CONSTRAINT "stock_transactions_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transactions" ADD CONSTRAINT "stock_transactions_created_asset_id_fkey" FOREIGN KEY ("created_asset_id") REFERENCES "assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transactions" ADD CONSTRAINT "stock_transactions_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "floor_plans" ADD CONSTRAINT "floor_plans_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "floor_rooms" ADD CONSTRAINT "floor_rooms_floor_plan_id_fkey" FOREIGN KEY ("floor_plan_id") REFERENCES "floor_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_placements" ADD CONSTRAINT "device_placements_floor_plan_id_fkey" FOREIGN KEY ("floor_plan_id") REFERENCES "floor_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_placements" ADD CONSTRAINT "device_placements_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

