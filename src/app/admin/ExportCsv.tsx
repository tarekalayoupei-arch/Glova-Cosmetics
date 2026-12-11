"use client";

/** Downloads the given rows as a CSV file, built in the browser. */
export default function ExportCsv({ filename, rows, label }: { filename: string; rows: (string | number)[][]; label: string }) {
  function download() {
    const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }
  return (
    <button type="button" onClick={download} className="rounded-full border border-[#dfc1b5] bg-white px-4 py-2 text-xs font-medium text-[#2e1520] transition hover:border-[#9a5d52] hover:text-[#9a5d52]">
      {label}
    </button>
  );
}
