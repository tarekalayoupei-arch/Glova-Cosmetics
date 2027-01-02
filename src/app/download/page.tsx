import type { Metadata } from "next";

export const metadata: Metadata = { title: "Download project", robots: { index: false, follow: false } };

export default function DownloadPage() {
  return (
    <main className="min-h-screen bg-[#fdf0eb] px-5 py-16 text-[#2e1520]">
      <section className="mx-auto max-w-lg space-y-6 rounded-2xl border border-[#dfc1b5] bg-white p-8 text-center shadow-sm">
        <img src="/images/glova-logo.png" alt="Glova Cosmetics" className="mx-auto h-16 object-contain" />
        <h1 className="font-serif text-3xl italic">Glova website files</h1>

        <div className="rounded-2xl border-2 border-[#9a5d52] bg-[#fdf0eb] p-5">
          <h2 className="font-serif text-2xl italic">Only the edited files + the photos</h2>
          <p className="mt-2 text-sm leading-6 text-[#4a2535]">
            13 code files and 14 photos, each in the same folder path as GitHub. Read{" "}
            <code>WHERE-TO-UPLOAD.txt</code> inside for where every file goes.
          </p>
          <a href="/downloads/Glova-Edited-Files.zip" download className="mt-4 inline-block rounded-full bg-[#2e1520] px-8 py-3 text-sm text-white hover:opacity-90">
            Download Glova-Edited-Files.zip (1.6 MB)
          </a>
        </div>

        <hr className="border-[#dfc1b5]" />
        <h2 className="font-serif text-2xl italic">The whole website</h2>
        <p className="text-sm leading-6 text-[#4a2535]">
          The complete Option A website source for uploading to GitHub. It does not contain passwords or live data.
        </p>
        <a href="/downloads/Glova-Option-A.zip" download className="inline-block rounded-full bg-[#9a5d52] px-8 py-3 text-sm text-white hover:opacity-90">
          Download Glova-Option-A.zip (4.0 MB)
        </a>
        <p className="text-xs text-[#9a5d52]">
          After downloading: extract it, then upload the <strong>contents</strong> of the <code>Glova-Option-A</code> folder to your GitHub repository.
        </p>
        <hr className="border-[#dfc1b5]" />
        <h2 className="font-serif text-2xl italic">Latest update only</h2>
        <p className="text-sm leading-6 text-[#4a2535]">
          Only the files changed in the latest update, in the same folders as your GitHub repository. Read <code>UPDATE-FILES.txt</code> inside for where each file goes.
        </p>
        <a href="/downloads/Glova-Update.zip" download className="inline-block rounded-full bg-[#2e1520] px-8 py-3 text-sm text-white hover:opacity-90">
          Download Glova-Update.zip
        </a>
        <hr className="border-[#dfc1b5]" />
        <h2 className="font-serif text-2xl italic">The 5 new hero photos</h2>
        <p className="text-sm leading-6 text-[#4a2535]">
          Just the 5 new photos for the top slider, ready to put in the <code>public/images/</code> folder.
        </p>
        <a href="/downloads/Glova-New-Hero-Photos.zip" download className="inline-block rounded-full bg-[#9a5d52] px-8 py-3 text-sm text-white hover:opacity-90">
          Download Glova-New-Hero-Photos.zip (461 KB)
        </a>
        <hr className="border-[#dfc1b5]" />
        <h2 className="font-serif text-2xl italic">Website photos only</h2>
        <p className="text-sm leading-6 text-[#4a2535]">
          Every photo on the website: the logo, all 8 hero slider photos, the 6 lifestyle photos, and all 29 product photos named by brand and product, plus a list saying where each photo came from.
        </p>
        <a href="/downloads/Glova-Photos.zip" download className="inline-block rounded-full border border-[#9a5d52] px-8 py-3 text-sm text-[#9a5d52] hover:bg-[#f4e2db]">
          Download Glova-Photos.zip (3.7 MB)
        </a>
        <p className="text-xs"><a href="/" className="underline">Back to the website</a></p>
      </section>

      <section className="mx-auto mt-10 max-w-4xl space-y-5 rounded-2xl border border-[#dfc1b5] bg-white p-8 shadow-sm">
        <div className="text-center">
          <h2 className="font-serif text-3xl italic">If a ZIP will not download</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-[#4a2535]">
            Save each photo on its own instead: right-click (or long-press on a phone) the image below and choose
            <strong> Save image as</strong>. Each one must then go into the <code>public/images/</code> folder in GitHub.
          </p>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          {newHeroPhotos.map((photo) => (
            <figure key={photo.file} className="space-y-2">
              <a href={photo.src}>
                <img src={photo.src} alt={photo.note} className="aspect-[16/9] w-full rounded-xl border border-[#dfc1b5] object-cover" />
              </a>
              <figcaption className="text-xs leading-5 text-[#4a2535]">
                <code className="font-semibold">{photo.file}</code>
                <span className="block text-[#9a5d52]">{photo.note}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>
    </main>
  );
}

const newHeroPhotos = [
  { file: "hero-glow-skin.jpg", src: "/images/hero-glow-skin.jpg", note: "Slider photo 2 — close-up of glowing fresh skin" },
  { file: "hero-texture.jpg", src: "/images/hero-texture.jpg", note: "Slider photo 4 — serum drop / product texture" },
  { file: "hero-sunscreen.jpg", src: "/images/hero-sunscreen.jpg", note: "Slider photo 6 — sunscreen in sunlight" },
  { file: "hero-hair.jpg", src: "/images/hero-hair.jpg", note: "Slider photo 7 — long shiny hair (hair care)" },
  { file: "hero-gift-boxes.jpg", src: "/images/hero-gift-boxes.jpg", note: "Slider photo 8 — pink gift boxes with ribbons" },
];

