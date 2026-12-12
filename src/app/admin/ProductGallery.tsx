"use client";

import { useState } from "react";
import ImageInput from "./ImageInput";
import { saveGallery } from "./actions";

/** The photos of one product. The first photo is the main photo shown on the product cards. */
export default function ProductGallery({ productId, images }: { productId: number; images: string[] }) {
  const [photos, setPhotos] = useState<string[]>(images);
  const move = (index: number, step: number) =>
    setPhotos((current) => {
      const target = index + step;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  const button = "rounded-full border border-[#dfc1b5] bg-white px-2.5 py-1 text-xs transition hover:border-[#9a5d52] disabled:opacity-40";

  return (
    <div className="rounded-xl border border-[#dfc1b5]/60 bg-[#fdf8f6] p-4 md:col-span-2 xl:col-span-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Product photos</h3>
          <p className="mt-0.5 text-xs text-[#6b5a56]">The first photo is the main photo on the product cards. Add up to 12 photos, then press “Save photos”.</p>
        </div>
      </div>
      <ol className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {photos.map((src, index) => (
          <li key={`${src}-${index}`} className="space-y-1.5 rounded-xl border border-[#dfc1b5]/60 bg-white p-2">
            <img src={src} alt={`Product photo ${index + 1}`} className="aspect-square w-full rounded-lg bg-[#fdf0eb] object-contain p-1" />
            <div className="flex flex-wrap gap-1.5">
              {index === 0 ? <span className="rounded-full bg-[#2e1520] px-2 py-0.5 text-[10px] font-medium text-white">Main photo</span> : <button type="button" onClick={() => setPhotos((current) => [current[index], ...current.filter((_, position) => position !== index)])} className="rounded-full bg-[#9a5d52] px-2 py-0.5 text-[10px] font-medium text-white">Set as main</button>}
              <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label={`Move photo ${index + 1} left`} title="Move left" className={button}>←</button>
              <button type="button" onClick={() => move(index, 1)} disabled={index === photos.length - 1} aria-label={`Move photo ${index + 1} right`} title="Move right" className={button}>→</button>
              <button type="button" onClick={() => setPhotos((current) => current.filter((_, position) => position !== index))} aria-label={`Remove photo ${index + 1}`} className="px-1.5 text-xs text-[#b2453a] underline underline-offset-4">Remove</button>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-3">
        <ImageInput label="Add a product photo" placeholder="Photo URL or upload" onChange={(url) => setPhotos((current) => (current.length < 12 ? [...current, url] : current))} />
      </div>
      <form action={saveGallery} className="mt-3 flex flex-wrap items-center gap-3">
        <input type="hidden" name="id" value={productId} />
        <input type="hidden" name="images" value={JSON.stringify(photos)} />
        <button className="rounded-full bg-[#2e1520] px-5 py-2.5 text-xs font-medium text-white transition hover:opacity-90">Save photos</button>
        <span className="text-xs text-[#6b5a56]">{photos.length} of 12 photos</span>
      </form>
    </div>
  );
}
