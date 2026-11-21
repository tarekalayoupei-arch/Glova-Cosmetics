# Glova Cosmetics — Option A

**Option A is the selected and only Glova website.** The project preview is private. To make the site public, publish this project on Render and connect the existing AEserver domain.

## Development milestone completed

- Arabic / English switcher with right-to-left layout; Arabic product names and descriptions (editable in the admin dashboard).
- WhatsApp ordering from each product page and from the shopping bag, using the number saved in Settings.
- Individual product pages with ratings, availability, related products, share/copy link, and product enquiry form.
- Catalog sorting, saved products, and load-more browsing.
- Admin controls for product visibility, featured status, stock, badges, sort order, and product duplication.
- Customer enquiry inbox in the admin dashboard, with status tracking for general, product, and wholesale enquiries.
- Admin summary counts for products, enquiries, orders, and subscribers.
- SEO support with product metadata, product structured data, `sitemap.xml`, and `robots.txt`.

## What the ZIP is for

The ZIP is a portable backup of the website files: the design, code, Glova logo, original product photos, starter catalog, and hosting setup. Keep a copy on your laptop so you can rebuild the site or give the files to a developer later. It is not a browser shortcut: opening or extracting the ZIP does not run or publish the website.

`release/Glova-Option-A.zip` is the source-only handoff. The ZIP does not contain environment secrets or a backup of live data such as later catalog edits, uploaded photos, orders, or newsletter signups. On the live site, those are stored in PostgreSQL and need a separate database backup. The project maintainer can regenerate the source ZIP from the current files with `python3 scripts/package-website.py`.

## Run the website after uploading to GitHub

GitHub stores the files; Render runs Glova. The steps below use the existing `render.yaml` to create the website and database together. No terminal commands are needed on your laptop.

1. **Check your upload.** In your **private** GitHub repository, `render.yaml`, `package.json`, `src`, `public`, and `drizzle` should appear at the top level. If only the ZIP or an enclosing `Glova-Option-A` folder appears, upload the extracted folder's contents instead. Never upload `.env` files, database backups, `node_modules`, or `.next`.
2. **Connect the repository.** Sign in to the [Render dashboard](https://dashboard.render.com/), then select **New → Blueprint**. Connect your GitHub account if prompted, grant access to the Glova repository, and click **Connect** next to it.
3. **Deploy.** Name the Blueprint `glova-cosmetics`, select the branch you uploaded to (usually `main`), and leave the Blueprint path as `render.yaml`. Review charges for the paid website and PostgreSQL database, then click **Deploy Blueprint**. Render creates both services, applies the database migration, and starts the website automatically.
4. **Open your website.** After deployment succeeds, open the **glova-cosmetics** web service in Render and click the HTTPS address ending in `.onrender.com` at the top of that page. That's your running storefront; your laptop can be off.

## Connect the official AEserver address

In the same Render web service, go to **Settings → Custom Domains** and add the domain registered with AEserver. In AEserver DNS management, use the website records shown in Render. If the domain already points to an existing site, change those records only when ready to replace it. Leave mail records and nameservers unchanged. Verify the domain in Render and wait for HTTPS to be active, then open your domain in your browser.

## Edit the live site

Visit `/admin` on your official website to edit the catalog and site settings in the browser; you do not need to edit or re-upload the ZIP. Sign in with the `ADMIN_PASSWORD` generated under **Environment** in the Render web service and keep it private. Product changes, site settings, and uploaded images are stored in PostgreSQL and survive redeployment. Uploads support PNG, JPEG, and WebP up to 2 MB. A new deployment starts with the company-profile catalog; changes made only in the project preview are not copied automatically.

Prices from the company-profile import are placeholders. The public site shows the catalog and enquiry links without sample prices or order requests. Keep `GLOVA_ENABLE_ORDER_REQUESTS` unset until prices have been verified and ordering is ready. No online payments are configured.
