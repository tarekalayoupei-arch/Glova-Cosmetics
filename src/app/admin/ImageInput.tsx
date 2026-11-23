"use client";

import { useRef, useState } from "react";
import type { ChangeEvent } from "react";

export default function ImageInput({
  name,
  label,
  defaultValue = "",
  placeholder = "Image URL or upload",
  required = false,
}: {
  name: string;
  label?: string;
  defaultValue?: string;
  placeholder?: string;
  required?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [val, setVal] = useState(defaultValue);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { setStatus("Choose an image no larger than 2 MB."); return; }
    setBusy(true);
    setStatus("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const response = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await response.json();
      if (response.ok && typeof data.url === "string") {
        setVal(data.url);
        setStatus("Photo uploaded. Save your changes to publish it.");
      } else {
        setStatus(data.error || "Could not upload the photo.");
      }
    } catch {
      setStatus("Could not upload the photo. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="flex gap-2 items-center">
        <input name={name} aria-label={label} value={val} onChange={(e) => setVal(e.target.value)} placeholder={placeholder} required={required} className="w-full min-w-0 border border-[#dfc1b5] rounded-lg px-3 py-2 text-sm bg-white" />
        <button type="button" disabled={busy} onClick={() => input.current?.click()} className="shrink-0 rounded-lg border border-[#dfc1b5] bg-[#fdf0eb] hover:bg-[#f4e2db] px-3 py-2 text-xs text-[#2e1520]">
          {busy ? "Uploading…" : "Upload"}
        </button>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" onChange={onFile} hidden />
      </div>
      {val && <img src={val} alt="Preview" className="h-12 w-auto rounded border border-[#dfc1b5] bg-white object-contain p-1" />}
      {status && <p role="status" className="text-xs text-[#4a2535]">{status}</p>}
    </div>
  );
}
