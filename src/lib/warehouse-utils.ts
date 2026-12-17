/** Pure client/server-safe WMS types and calculations. No database or Node-only imports. */
export type WarehouseBatch = {
  id: string;
  productId: number;
  barcode: string;
  title: string;
  image: string;
  boxes: number;
  unitsPerBox: number;
  looseUnits: number;
  expiry: string;
  costPrice: number | null;
};

export function warehouseUnits(batch: Pick<WarehouseBatch, "boxes" | "unitsPerBox" | "looseUnits">) {
  return Math.max(0, batch.boxes) * Math.max(1, batch.unitsPerBox) + Math.max(0, batch.looseUnits);
}

export type FefoTone = { className: string; label: string };
export function fefoExpiryTone(expiry: string, enabled = true): FefoTone {
  if (!expiry || !enabled) return { className: "border-[#f1e4df]", label: expiry || "No expiry" };
  const days = Math.floor((Date.parse(`${expiry}T00:00:00`) - Date.now()) / 86400000);
  if (days < 90) return { className: "border-[#e6a39a] bg-[#fdecea]", label: days < 0 ? "EXPIRED" : "< 3 months" };
  if (days <= 240) return { className: "border-[#e8c987] bg-[#fbf3dd]", label: "3–8 months" };
  return { className: "border-[#a9d5b7] bg-[#eef8f0]", label: "> 8 months" };
}
