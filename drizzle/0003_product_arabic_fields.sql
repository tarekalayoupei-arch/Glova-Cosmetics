ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "name_ar" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "description_ar" text DEFAULT '' NOT NULL;