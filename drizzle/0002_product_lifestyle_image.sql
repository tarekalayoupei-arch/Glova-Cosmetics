ALTER TABLE "products" ADD COLUMN "lifestyle_image" text DEFAULT '' NOT NULL;--> statement-breakpoint
UPDATE "products" SET "lifestyle_image" = CASE "category"
  WHEN 'Serums & Ampoules' THEN '/images/lifestyle/serums.jpg'
  WHEN 'Creams & Masks' THEN '/images/lifestyle/creams.jpg'
  WHEN 'Pads & Cleansers' THEN '/images/lifestyle/cleansers.jpg'
  WHEN 'Lip Care' THEN '/images/lifestyle/lip-care.jpg'
  WHEN 'Toner & Sun Care' THEN '/images/lifestyle/toner-sun.jpg'
  WHEN 'Hair Care' THEN '/images/lifestyle/hair-care.jpg'
  ELSE '' END
WHERE "lifestyle_image" = '';
