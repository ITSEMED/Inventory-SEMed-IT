-- Site detail page: contact info + photo gallery
ALTER TABLE "sites" ADD COLUMN "contact_name" TEXT;
ALTER TABLE "sites" ADD COLUMN "contact_phone" TEXT;
ALTER TABLE "sites" ADD COLUMN "photos" TEXT[] NOT NULL DEFAULT '{}';
