"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import {
  bulkProducts,
  deleteProduct,
  fetchLiveWarehouseBatchesAction,
  getProductInventoryInsights,
  getProductVideoUrl,
  getProductsWarehouseSyncState,
  publishWarehouseBatchesToCatalog,
  quickEditProduct,
  toggleProductLock,
} from "./actions";
import type { LiveWarehouseBatch, ProductCatalogMeta, ProductInventoryInsight, UnlinkedWarehouseBatchView } from "./actions";
import ExportCsv from "./ExportCsv";
import ReviewsPanel from "./ReviewsPanel";
import { WholesalePrintButton, usableThumbnailUrl } from "./WholesaleCatalog";

export type ProductRow = {
  id: number;
  name: string;
  nameAr: string;
  brand: string;
  category: string;
  size: string;
  description: string;
  price: number;
  stock: number | null;
  visible: boolean;
  featured: boolean;
  badge: string;
  image: string;
  costPrice?: number | null;
  wholesalePrice?: number | null;
  wholesaleMoq?: number | null;
  locked?: boolean;
  barcode?: string;
};

function Saving() {
  const { pending } = useFormStatus();
  return pending ? <span className="text-[10px] font-medium text-[#9a5d52]">Saving…</span> : null;
}

/** A one-field form: the change is saved as soon as the field is left or Enter is pressed. */
function Quick({ id, field, className, children }: { id: number; field: string; className?: string; children: ReactNode }) {
  return (
    <form action={quickEditProduct} className={`flex items-center gap-1.5 ${className ?? ""}`}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="field" value={field} />
      {children}
      <Saving />
    </form>
  );
}

const save = (element: HTMLInputElement) => element.form?.requestSubmit();
const onEnter = (event: KeyboardEvent<HTMLInputElement>) => {
  if (event.key === "Enter") {
    event.preventDefault();
    save(event.currentTarget);
  }
};

const panel = "rounded-2xl border border-[#dfc1b5]/60 bg-white shadow-xs";
const input = "rounded-lg border border-[#dfc1b5] bg-white px-3 py-1.5 text-[13px] outline-none focus:border-[#9a5d52] disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-400";
const dark = "rounded-full bg-[#2e1520] px-4 py-2 text-xs font-medium text-white transition hover:opacity-90 disabled:opacity-50";
const outlineBtn = "rounded-full border border-[#9a5d52] bg-white px-3.5 py-1.5 text-xs font-medium text-[#9a5d52] transition hover:bg-[#9a5d52] hover:text-white disabled:opacity-50";

function dispatchStockBadge(count: number) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("glova:stock-badge", { detail: { count } }));
  }
}

/**
 * Renders the real stored photo (`product.image` / `batch.image`) exactly as saved, with
 * `referrerPolicy="no-referrer"` so hotlink-guarded CDNs still load. No URL is blocked, rewritten or
 * hidden — a package glyph appears only when the stored URL is genuinely empty or fails to load.
 */
function Thumbnail({ src, alt, className, placeholderClassName }: { src: string; alt: string; className: string; placeholderClassName: string }) {
  const direct = usableThumbnailUrl(src);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [direct]);
  if (!direct || failed) {
    return (
      <span role="img" aria-label="No product image" className={placeholderClassName}>
        <svg width="55%" height="55%" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 8.5 12 3 3 8.5v7L12 21l9-5.5v-7Z" /><path d="M3 8.5 12 14l9-5.5" /><path d="M12 14v7" />
        </svg>
      </span>
    );
  }
  return (
    <img
      src={direct}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

/**
 * Canonical barcode key: strips the internal GLV- prefix plus every space/dash and case difference.
 * Deliberately barcode-only — title and brand similarity must never decide whether a batch is linked.
 */
function normalizeBarcode(raw: string): string {
  return (raw || "").trim().toUpperCase().replace(/^GLV-/, "").replace(/[\s\-_]/g, "");
}

function formatAed(fils: number | null | undefined): string {
  if (fils == null) return "—";
  return `AED ${(fils / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function ProductsManager({ list, currency, lowStockAlert = true, showProfit = true, isGuest = false }: { list: ProductRow[]; currency: string; lowStockAlert?: boolean; showProfit?: boolean; /** Guest preview: unit costs, profit & margin are redacted. */ isGuest?: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [brand, setBrand] = useState("all");
  const [category, setCategory] = useState("all");
  const [stock, setStock] = useState("all");
  // Amazon Seller Central style status tabs + quick sort for the Manage All Inventory grid.
  const [statusTab, setStatusTab] = useState<"all" | "active" | "locked" | "low">("all");
  const [sortBy, setSortBy] = useState<"available-desc" | "available-asc" | "price-desc" | "best">("available-desc");
  const [insights, setInsights] = useState<Record<number, ProductInventoryInsight>>({});
  const [selected, setSelected] = useState<number[]>([]);
  const [videoUrls, setVideoUrls] = useState<Record<number, string>>({});

  // Two-way Warehouse ↔ Products sync & Lock/Archive state
  const [catalogMeta, setCatalogMeta] = useState<Record<number, ProductCatalogMeta>>({});
  const [syncedStocks, setSyncedStocks] = useState<Record<number, number>>({});
  const [lockOverrides, setLockOverrides] = useState<Record<number, boolean>>({});
  const [visibleOverrides, setVisibleOverrides] = useState<Record<number, boolean>>({});
  const [lockingIds, setLockingIds] = useState<Record<number, boolean>>({});

  // Pull from Warehouse modal state
  const [unlinkedBatches, setUnlinkedBatches] = useState<UnlinkedWarehouseBatchView[]>([]);
  /** Freshest batches straight from the operations store (never the stale page prop). */
  const [liveBatches, setLiveBatches] = useState<LiveWarehouseBatch[]>([]);
  const [pullModalOpen, setPullModalOpen] = useState(false);
  const [pullLoading, setPullLoading] = useState(false);
  const [pullQuery, setPullQuery] = useState("");
  const [selectedBatchIds, setSelectedBatchIds] = useState<Set<string>>(() => new Set());
  const [publishing, setPublishing] = useState(false);
  const [syncNotice, setSyncNotice] = useState("");

  const noticeTimerRef = useRef<number | undefined>(undefined);
  const pullSearchRef = useRef<HTMLInputElement | null>(null);

  const refreshInventoryInsights = useCallback(async () => {
    try {
      const res = await getProductInventoryInsights();
      setInsights(res.products);
    } catch {
      /* Sales, reserved units and carton packs simply stay blank until the next refresh. */
    }
  }, []);

  const refreshLiveWarehouseBatches = useCallback(async () => {
    try {
      const res = await fetchLiveWarehouseBatchesAction();
      setLiveBatches(res.batches);
      return res.batches;
    } catch {
      return [] as LiveWarehouseBatch[];
    }
  }, []);

  const refreshWarehouseSync = useCallback(async () => {
    void refreshInventoryInsights();
    void refreshLiveWarehouseBatches();
    const snapshot = await getProductsWarehouseSyncState();
    setCatalogMeta(snapshot.meta);
    setSyncedStocks(snapshot.syncedStocks);
    setUnlinkedBatches(snapshot.unlinkedBatches);
    dispatchStockBadge(snapshot.activeLowStockCount);
    return snapshot;
  }, [refreshInventoryInsights, refreshLiveWarehouseBatches]);

  useEffect(() => {
    let active = true;
    Promise.all(list.map(async (product) => [product.id, await getProductVideoUrl(product.id)] as const))
      .then((entries) => {
        if (active) setVideoUrls(Object.fromEntries(entries));
      })
      .catch(() => { /* Video fields remain editable even if metadata cannot load. */ });

    void refreshInventoryInsights();
    getProductsWarehouseSyncState()
      .then((snapshot) => {
        if (!active) return;
        setCatalogMeta(snapshot.meta);
        setSyncedStocks(snapshot.syncedStocks);
        setUnlinkedBatches(snapshot.unlinkedBatches);
        setLockOverrides({});
        setVisibleOverrides({});
        dispatchStockBadge(snapshot.activeLowStockCount);
      })
      .catch(() => { /* Fallback to initial server list if sync fails. */ });

    return () => { active = false; };
  }, [list, refreshInventoryInsights]);

  useEffect(() => () => {
    window.clearTimeout(noticeTimerRef.current);
  }, []);

  useEffect(() => {
    if (!pullModalOpen) return;
    const frame = window.requestAnimationFrame(() => pullSearchRef.current?.focus());
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape" && !publishing) setPullModalOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [pullModalOpen, publishing]);

  const enrichedList = useMemo(
    () =>
      list.map((product) => {
        const meta = catalogMeta[product.id];
        const isLocked =
          product.id in lockOverrides
            ? lockOverrides[product.id]
            : Boolean(meta?.locked ?? product.locked);
        const effectiveStock = product.id in syncedStocks ? syncedStocks[product.id] : product.stock;
        const effectiveVisible = isLocked
          ? false
          : product.id in visibleOverrides
            ? visibleOverrides[product.id]
            : product.visible;
        const barcode = meta?.barcode || product.barcode || "";
        const warehouseLinked = product.id in syncedStocks;
        return {
          ...product,
          stock: effectiveStock,
          visible: effectiveVisible,
          locked: isLocked,
          barcode,
          warehouseLinked,
        };
      }),
    [list, catalogMeta, lockOverrides, syncedStocks, visibleOverrides],
  );

  // Exclude locked products from ALL Low-Stock Alerts & Sidebar Badge Counts
  const activeLowStockCount = useMemo(
    () => enrichedList.filter((product) => !product.locked && product.stock !== null && product.stock <= 10).length,
    [enrichedList],
  );
  const lockedCount = useMemo(
    () => enrichedList.filter((product) => product.locked).length,
    [enrichedList],
  );

  useEffect(() => {
    dispatchStockBadge(activeLowStockCount);
  }, [activeLowStockCount]);

  // Row status exactly as the Status column renders it, so tabs and pills can never disagree.
  const isActiveRow = (product: ProductRow & { locked?: boolean; visible?: boolean }) =>
    !product.locked && product.visible !== false;
  const activeCount = useMemo(() => enrichedList.filter(isActiveRow).length, [enrichedList]);
  const lockedInactiveCount = enrichedList.length - activeCount;

  const gridRows = useMemo(
    () =>
      enrichedList.map((product) => {
        const insight = insights[product.id];
        const cost = insight?.costPrice ?? product.costPrice ?? null;
        const net = cost === null ? null : product.price - cost;
        return {
          ...product,
          available: product.stock,
          reserved: insight?.reserved ?? 0,
          carton: insight?.carton ?? 0,
          soldUnits30: insight?.soldUnits30 ?? 0,
          soldRevenue30: insight?.soldRevenue30 ?? 0,
          b2bPrice: insight?.wholesalePrice ?? product.wholesalePrice ?? null,
          costPrice: cost,
          netPerUnit: net,
          marginPct: net !== null && product.price > 0 ? Math.round((net / product.price) * 1000) / 10 : null,
        };
      }),
    [enrichedList, insights],
  );

  const brands = useMemo(() => [...new Set(enrichedList.map((product) => product.brand).filter(Boolean))].sort(), [enrichedList]);
  const categories = useMemo(() => [...new Set(enrichedList.map((product) => product.category))].sort(), [enrichedList]);

  const shown = useMemo(() => {
    const tabbed = gridRows.filter((product) => {
      if (statusTab === "active") return isActiveRow(product);
      if (statusTab === "locked") return !isActiveRow(product);
      if (statusTab === "low") return isActiveRow(product) && product.available !== null && product.available <= 10;
      return true;
    });
    return tabbed;
  }, [gridRows, statusTab]);

  const searched = useMemo(() => {
    const wanted = query.trim().toLowerCase();
    const filtered = shown.filter((product) => {
      const brandMatch = brand === "all" || product.brand === brand;
      const catMatch = category === "all" || product.category === category;
      const stockMatch =
        stock === "all"
          ? true
          : stock === "locked"
            ? Boolean(product.locked)
            : stock === "out"
              ? !product.locked && product.stock === 0
              : stock === "low"
                ? !product.locked && product.stock !== null && product.stock <= 5
                : !product.locked && (product.stock === null || product.stock > 5);
      const searchMatch =
        !wanted ||
        `${product.name} ${product.nameAr} ${product.brand} ${product.category} ${product.barcode}`.toLowerCase().includes(wanted);
      return brandMatch && catMatch && stockMatch && searchMatch;
    });
    const value = (item: (typeof filtered)[number]) => (item.available === null ? Number.MAX_SAFE_INTEGER : item.available);
    return [...filtered].sort((a, b) => {
      if (sortBy === "available-desc") return value(b) - value(a);
      if (sortBy === "available-asc") return value(a) - value(b);
      if (sortBy === "price-desc") return b.price - a.price;
      return b.soldUnits30 - a.soldUnits30 || b.soldRevenue30 - a.soldRevenue30;
    });
  }, [shown, query, brand, category, stock, sortBy]);

  /** Live server batches merged with the server-computed unlinked list, so a just-scanned parcel shows
   *  up in Pull from Warehouse immediately instead of waiting for the next page render. */
  /**
   * STRICT BARCODE / PRODUCT-ID MATCHING ONLY.
   *
   * Root cause of the missing TOCOBO shades: the server-side unlinked list also compares titles and
   * brands, so seven distinct shade batches (8809835060805 / 80768 / 80775 …) were all treated as
   * "already linked" to the single existing TOCOBO product and hidden here.
   *
   * A warehouse batch counts as already in the Catalog ONLY when
   *   a) batch.productId equals an existing product id, or
   *   b) both sides have a non-empty barcode and normalizeBarcode(batch.barcode) === normalizeBarcode(product.barcode).
   * Title and brand similarity are never used, so every genuinely distinct parcel stays selectable.
   */
  const effectiveUnlinkedBatches = useMemo(() => {
    if (liveBatches.length === 0) return unlinkedBatches;

    const catalogIds = new Set(enrichedList.map((product) => product.id));
    const catalogBarcodes = new Set<string>();
    for (const product of enrichedList) {
      const code = normalizeBarcode(product.barcode || "");
      if (code) catalogBarcodes.add(code);
    }

    const isAlreadyInCatalog = (batch: LiveWarehouseBatch) => {
      if (batch.productId > 0 && catalogIds.has(batch.productId)) return true;
      const code = normalizeBarcode(batch.barcode || "");
      return Boolean(code) && catalogBarcodes.has(code);
    };

    const isUsable = (batch: LiveWarehouseBatch) => {
      if (batch.hidden === true || /#wms-hidden$/i.test(batch.image || "")) return false;
      return Math.max(0, batch.boxes) * Math.max(1, batch.unitsPerBox) + Math.max(0, batch.looseUnits) > 0;
    };

    // Group repeated lots of one EAN into a single selectable row; distinct barcodes stay distinct.
    const groups = new Map<string, LiveWarehouseBatch[]>();
    for (const batch of liveBatches) {
      if (!isUsable(batch) || isAlreadyInCatalog(batch)) continue;
      const key = normalizeBarcode(batch.barcode || "") || `batch:${batch.id}`;
      const group = groups.get(key);
      if (group) group.push(batch);
      else groups.set(key, [batch]);
    }

    const rows: UnlinkedWarehouseBatchView[] = [];
    const seenIds = new Set<string>();
    for (const [key, group] of groups) {
      const primary = group[0];
      if (!primary) continue;
      const boxes = group.reduce((sum, b) => sum + Math.max(0, b.boxes), 0);
      const looseUnits = group.reduce((sum, b) => sum + Math.max(0, b.looseUnits), 0);
      const unitsPerBox = Math.max(1, ...group.map((b) => Math.max(1, b.unitsPerBox || 1)));
      rows.push({
        id: primary.id,
        productId: primary.productId,
        barcode: primary.barcode,
        title: primary.title,
        image: primary.image,
        boxes,
        unitsPerBox,
        looseUnits,
        totalUnits: boxes * unitsPerBox + looseUnits,
        expiry: group
          .map((b) => (b.expiry || "").trim())
          .filter(Boolean)
          .sort()[0] ?? "",
        costPrice: group.map((b) => b.costPrice).find((v) => v !== null && v !== undefined) ?? null,
      } as UnlinkedWarehouseBatchView);
      for (const b of group) seenIds.add(b.id);
      if (key !== primary.id) seenIds.add(key);
    }

    // The server-derived list is filtered through the SAME strict rule (no title/brand similarity), so a
    // fallback path can never re-hide the TOCOBO shade batches.
    const merged = [...rows];
    for (const batch of unlinkedBatches) {
      if (seenIds.has(batch.id)) continue;
      const rawAny = batch as unknown as { productId?: number };
      if (rawAny.productId && catalogIds.has(rawAny.productId)) continue;
      const code = normalizeBarcode(batch.barcode || "");
      if (code && catalogBarcodes.has(code)) continue;
      merged.push(batch);
    }
    return merged;
  }, [liveBatches, unlinkedBatches, enrichedList]);

  const filteredUnlinkedBatches = useMemo(() => {
    const wanted = pullQuery.trim().toLowerCase();
    if (!wanted) return effectiveUnlinkedBatches;
    const tokens = wanted.split(/\s+/).filter(Boolean);
    return effectiveUnlinkedBatches.filter((batch) => {
      const haystack = `${batch.title} ${batch.barcode} ${batch.totalUnits}`.toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
  }, [effectiveUnlinkedBatches, pullQuery]);

  const toggle = (id: number) => setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));

  async function handleToggleLock(product: ProductRow & { locked?: boolean }) {
    if (lockingIds[product.id]) return;
    const nextLocked = !product.locked;

    setLockingIds((current) => ({ ...current, [product.id]: true }));
    setLockOverrides((current) => ({ ...current, [product.id]: nextLocked }));
    if (nextLocked) {
      setVisibleOverrides((current) => ({ ...current, [product.id]: false }));
    }

    try {
      const res = await toggleProductLock(product.id, nextLocked);
      setCatalogMeta((current) => ({
        ...current,
        [product.id]: { ...current[product.id], locked: res.locked },
      }));
      setVisibleOverrides((current) => ({ ...current, [product.id]: res.visible }));
      dispatchStockBadge(res.activeLowStockCount);
      router.refresh();
    } finally {
      setLockingIds((current) => {
        const next = { ...current };
        delete next[product.id];
        return next;
      });
    }
  }

  function openPullFromWarehouseModal() {
    setPullQuery("");
    setSelectedBatchIds(new Set());
    setPullModalOpen(true);
    setPullLoading(true);
    // Same live source WarehouseInventory reads from (fetchLiveWarehouseBatchesAction -> getWarehouseBatches).
    // Awaited so newly added TOCOBO parcels are already in the list when the modal paints.
    void refreshWarehouseSync()
      .then(() => refreshLiveWarehouseBatches())
      .catch(() => undefined)
      .finally(() => setPullLoading(false));
  }

  function closePullFromWarehouseModal() {
    if (publishing) return;
    setPullModalOpen(false);
  }

  function toggleBatchSelection(batchId: string) {
    setSelectedBatchIds((current) => {
      const next = new Set(current);
      if (next.has(batchId)) next.delete(batchId);
      else next.add(batchId);
      return next;
    });
  }

  function selectAllUnlinked() {
    setSelectedBatchIds(new Set(filteredUnlinkedBatches.map((batch) => batch.id)));
  }

  function clearUnlinkedSelection() {
    setSelectedBatchIds(new Set());
  }

  async function handlePublishSelected() {
    if (publishing || selectedBatchIds.size === 0) return;
    setPublishing(true);
    window.clearTimeout(noticeTimerRef.current);
    try {
      const res = await publishWarehouseBatchesToCatalog(Array.from(selectedBatchIds));
      await refreshWarehouseSync();
      setPullModalOpen(false);
      setSelectedBatchIds(new Set());
      setSyncNotice(`✓ Published ${res.createdCount} ${res.createdCount === 1 ? "product" : "products"} from Warehouse`);
      noticeTimerRef.current = window.setTimeout(() => setSyncNotice(""), 4000);
      dispatchStockBadge(res.activeLowStockCount);
      router.refresh();
    } finally {
      setPublishing(false);
    }
  }

  const csv = [
    ["ID", "Name", "Name (Arabic)", "Brand", "Category", "Barcode", "Size", "Description", "Price (AED)", "Stock", "Badge", "Visible", "Featured", "Locked"],
    ...searched.map((product) => [
      product.id,
      product.name,
      product.nameAr,
      product.brand,
      product.category,
      product.barcode || "",
      product.size,
      product.description,
      (product.price / 100).toFixed(2),
      product.stock ?? "",
      product.badge,
      product.visible ? "Yes" : "No",
      product.featured ? "Yes" : "No",
      product.locked ? "Yes" : "No",
    ]),
  ];

  return (
    <section className={panel} aria-labelledby="catalog-title">
      {lowStockAlert && activeLowStockCount > 0 && (
        <div role="alert" className="border-b border-[#e8c987] bg-[#fbf3dd] px-4 py-2 text-xs font-medium text-[#5b4310]">
          Low-stock alert: {activeLowStockCount} active product(s) at 10 units or fewer
          {lockedCount > 0 ? ` (${lockedCount} locked product${lockedCount === 1 ? "" : "s"} excluded)` : ""}.
        </div>
      )}

      <ReviewsPanel products={list} isGuest={isGuest} />

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#f1e4df] p-4">
        <div>
          <h2 id="catalog-title" className="font-serif text-2xl italic text-[#9a5d52]">Catalog &amp; inventory</h2>
          <p className="text-xs text-[#6b5a56]">
            {enrichedList.length} products
            {lockedCount > 0 ? ` · ${lockedCount} locked/archived` : ""} · live two-way warehouse stock sync enabled.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {syncNotice && (
            <span role="status" className="rounded-full border border-[#a9d5b7] bg-[#e9f6ee] px-3 py-1 text-xs font-semibold text-[#1d5634]">
              {syncNotice}
            </span>
          )}
          <button
            type="button"
            onClick={openPullFromWarehouseModal}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#2e1520] px-4 py-2 text-xs font-medium text-white transition hover:opacity-90"
          >
            <span>Pull from Warehouse</span>
            {unlinkedBatches.length > 0 && (
              <span className="rounded-full bg-[#e3b3a8] px-1.5 py-0.2 text-[10px] font-bold text-[#2e1520]">
                {unlinkedBatches.length}
              </span>
            )}
          </button>
          <WholesalePrintButton items={enrichedList} currency={currency} />
          <ExportCsv filename="glova-catalog.csv" rows={csv} label="Export catalog CSV" />
        </div>
      </div>

      {/* Amazon Seller Central status tabs with live counts */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#f1e4df] px-3 py-2.5" role="tablist" aria-label="Listing status">
        {([
          { id: "all", label: "All Listings", count: enrichedList.length, tone: "border-[#9a5d52] bg-[#2e1520] text-white" },
          { id: "active", label: "Active", count: activeCount, tone: "border-[#a9d5b7] bg-[#e9f6ee] text-[#1d5634]" },
          { id: "locked", label: "Locked / Inactive", count: lockedInactiveCount, tone: "border-stone-300 bg-stone-100 text-stone-700" },
          { id: "low", label: "Low Stock", count: activeLowStockCount, tone: "border-[#e8c987] bg-[#fbf3dd] text-[#5b4310]" },
        ] as const).map((tab) => {
          const active = statusTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setStatusTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                active ? tab.tone : "border-[#dfc1b5]/70 bg-white text-[#6b5a56] hover:border-[#9a5d52] hover:text-[#2e1520]"
              }`}
            >
              <span>{tab.label}</span>
              <span className={`tabular-nums ${active ? "" : "text-[#9a5d52]"}`}>{tab.count}</span>
            </button>
          );
        })}
      </div>

      {/* Stacked 2-column filter grid on mobile · Horizontal bar on md+ */}
      <div className="grid grid-cols-2 gap-2 p-3 md:flex md:flex-wrap md:items-center">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search name, Arabic name, brand, barcode…"
          aria-label="Search products"
          className={`${input} col-span-2 py-2 md:min-w-52 md:flex-1`}
        />
        <select value={brand} onChange={(event) => setBrand(event.target.value)} aria-label="Filter by brand" className={`${input} py-2`}>
          <option value="all">All brands</option>
          {brands.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter by category" className={`${input} py-2`}>
          <option value="all">All categories</option>
          {categories.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <select value={stock} onChange={(event) => setStock(event.target.value)} aria-label="Filter by stock" className={`${input} col-span-2 py-2 md:col-span-1`}>
          <option value="all">Any stock level</option>
          <option value="low">Low stock (≤ 5)</option>
          <option value="out">Out of stock (0)</option>
          <option value="ok">In stock</option>
          <option value="locked">Locked / Archived ({lockedCount})</option>
        </select>
        <select
          value={sortBy}
          onChange={(event) => setSortBy(event.target.value as typeof sortBy)}
          aria-label="Sort inventory"
          className={`${input} col-span-2 py-2 md:col-span-1 md:min-w-44`}
        >
          <option value="available-desc">Available: High to Low</option>
          <option value="available-asc">Available: Low to High</option>
          <option value="price-desc">Price: High to Low</option>
          <option value="best">Best Selling</option>
        </select>
      </div>

      {selected.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-y border-[#9a5d52]/40 bg-[#fbf5f2] px-3 py-2 text-xs">
          <span className="font-medium">{selected.length} selected</span>
          <form action={bulkProducts}><input type="hidden" name="ids" value={selected.join(",")} /><input type="hidden" name="action" value="show" /><button className={dark}>Show in shop</button></form>
          <form action={bulkProducts}><input type="hidden" name="ids" value={selected.join(",")} /><input type="hidden" name="action" value="hide" /><button className={dark}>Hide from shop</button></form>
          <form action={bulkProducts} className="flex items-center gap-2">
            <input type="hidden" name="ids" value={selected.join(",")} />
            <input type="hidden" name="action" value="badge" />
            <input name="badge" maxLength={40} placeholder="Badge, e.g. Bestseller" aria-label="Badge for selected products" className={`${input} py-2`} />
            <button className={dark}>Set badge</button>
          </form>
          <button type="button" onClick={() => setSelected([])} className="text-[#9a5d52] underline underline-offset-4">Clear</button>
        </div>
      )}

      {/* Mobile Touch-Friendly Product Cards (< md) */}
      <div className="space-y-3 p-3 md:hidden">
        {shown.length === 0 && (
          <p className="py-10 text-center text-sm text-[#6b5a56]">No products match.</p>
        )}
        {searched.map((product) => {
          const isLocked = Boolean(product.locked);
          return (
            <article
              key={product.id}
              className={`space-y-2.5 rounded-xl border p-3.5 shadow-xs transition-opacity ${
                isLocked ? "border-stone-200 bg-stone-50 opacity-60" : "border-[#dfc1b5]/70 bg-white"
              }`}
            >
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  aria-label={`Select ${product.name}`}
                  checked={selected.includes(product.id)}
                  onChange={() => toggle(product.id)}
                  className="mt-1 h-4 w-4 shrink-0 accent-[#9a5d52]"
                />
                <Thumbnail
                  src={product.image}
                  alt={product.name}
                  className="h-14 w-14 min-w-[56px] shrink-0 rounded-lg border border-[#ead7cf] bg-white object-contain p-1"
                  placeholderClassName="flex h-14 w-14 min-w-[56px] shrink-0 items-center justify-center rounded-lg border border-[#ead7cf] bg-white text-[#9a5d52]"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="line-clamp-2 text-xs font-semibold leading-4 text-[#2e1520]">{product.name}</p>
                    {isLocked && (
                      <span className="rounded-full border border-stone-300 bg-stone-200/80 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-stone-700">
                        Locked
                      </span>
                    )}
                    {product.warehouseLinked && (
                      <span className="rounded-full border border-[#dfc1b5] bg-[#fdf0eb] px-2 py-0.5 text-[9px] font-semibold text-[#9a5d52]" title="Stock synced from active Warehouse batches">
                        WMS
                      </span>
                    )}
                  </div>
                  {product.nameAr && <p className="mt-0.5 truncate text-xs text-[#6b5a56]" dir="rtl" lang="ar">{product.nameAr}</p>}
                  <p className="mt-0.5 text-[11px] text-[#6b5a56]">
                    {product.brand || "—"} · {product.category}
                    {product.barcode ? ` · ${product.barcode}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={Boolean(lockingIds[product.id])}
                      onClick={() => void handleToggleLock(product)}
                      aria-pressed={isLocked}
                      aria-label={isLocked ? `Unlock ${product.name}` : `Lock and archive ${product.name}`}
                      title={isLocked ? "Locked (hidden from shop & alerts) — click to unlock" : "Lock / Freeze product (hide from shop & exclude from low-stock alerts)"}
                      className={`inline-flex h-7 w-7 items-center justify-center rounded-full border transition ${
                        isLocked
                          ? "border-stone-700 bg-stone-700 text-white hover:bg-[#2e1520]"
                          : "border-[#dfc1b5] bg-white text-[#6b5a56] hover:border-[#9a5d52] hover:text-[#2e1520]"
                      }`}
                    >
                      {isLocked ? (
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <rect x="4" y="11" width="16" height="10" rx="2" />
                          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                        </svg>
                      ) : (
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <rect x="4" y="11" width="16" height="10" rx="2" />
                          <path d="M8 11V7a4 4 0 0 1 7.9-1" />
                        </svg>
                      )}
                    </button>
                    <a href={`/admin?tab=products&edit=${product.id}`} className="rounded-full border border-[#9a5d52] px-2.5 py-0.5 text-[11px] font-medium text-[#9a5d52]">
                      Edit
                    </a>
                  </div>
                  <div className="flex items-center gap-2">
                    <Quick id={product.id} field="visible">
                      <label className="flex items-center gap-1 text-[10px] text-[#6b5a56]">
                        <input
                          key={`m-vis-${product.id}-${product.visible}-${isLocked}`}
                          type="checkbox"
                          name="value"
                          value="true"
                          disabled={isLocked}
                          defaultChecked={product.visible}
                          onChange={(event) => event.currentTarget.form?.requestSubmit()}
                          aria-label={`${product.name} visible in shop`}
                          className="h-4 w-4 accent-[#9a5d52] disabled:cursor-not-allowed"
                        />
                        Vis
                      </label>
                    </Quick>
                    <Quick id={product.id} field="featured">
                      <input
                        key={`m-feat-${product.id}-${product.featured}`}
                        type="checkbox"
                        name="value"
                        value="true"
                        disabled={isLocked}
                        defaultChecked={product.featured}
                        onChange={(event) => event.currentTarget.form?.requestSubmit()}
                        aria-label={`${product.name} featured`}
                        className="h-5 w-5 cursor-pointer appearance-none text-xl leading-none text-[#e0b35a] outline-none before:content-['☆'] checked:before:content-['★'] disabled:cursor-not-allowed"
                      />
                    </Quick>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-0.5">
                  <span className="block text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">RETAIL</span>
                  <Quick id={product.id} field="price">
                    <input key={`m-price-${product.id}-${product.price}`} name="value" type="number" step="0.01" min="0" disabled={isLocked} defaultValue={(product.price / 100).toFixed(2)} onBlur={(event) => save(event.currentTarget)} onKeyDown={onEnter} aria-label={`Price of ${product.name}`} className={`${input} w-full py-2 text-xs`} />
                  </Quick>
                </div>
                <div className="space-y-0.5">
                  <span className="block text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">COST</span>
                  {isGuest ? (
                    <p className="w-full rounded-lg border border-dashed border-[#dfc1b5] bg-[#fdfaf8] px-2 py-2 text-xs tabular-nums text-[#6b5a56]" title="Unit costs are hidden in Guest Preview">—</p>
                  ) : (
                    <Quick id={product.id} field="costPrice">
                      <input key={`m-cost-${product.id}-${product.costPrice ?? "null"}`} name="value" type="number" step="0.01" min="0" disabled={isLocked} defaultValue={product.costPrice != null ? (product.costPrice / 100).toFixed(2) : ""} placeholder="—" onBlur={(event) => save(event.currentTarget)} onKeyDown={onEnter} aria-label={`Cost price of ${product.name}`} className={`${input} w-full py-2 text-xs`} />
                    </Quick>
                  )}
                </div>
                <div className="space-y-0.5">
                  <span className="block text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">STOCK</span>
                  <Quick id={product.id} field="stock">
                    <input
                      key={`m-stock-${product.id}-${product.stock ?? "null"}`}
                      name="value"
                      type="number"
                      min="0"
                      step="1"
                      disabled={isLocked}
                      defaultValue={product.stock ?? ""}
                      placeholder="—"
                      onBlur={(event) => save(event.currentTarget)}
                      onKeyDown={onEnter}
                      aria-label={`Stock of ${product.name}`}
                      className={`${input} w-full py-2 text-xs ${
                        !isLocked && product.stock === 0
                          ? "bg-[#fdecea]"
                          : !isLocked && product.stock !== null && product.stock <= 5
                            ? "bg-[#fbf3dd]"
                            : ""
                      }`}
                    />
                  </Quick>
                </div>
                <div className="space-y-0.5">
                  <span className="block text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">WHOLESALE</span>
                  <Quick id={product.id} field="wholesalePrice">
                    <input key={`m-ws-${product.id}-${product.wholesalePrice ?? "null"}`} name="value" type="number" step="0.01" min="0" disabled={isLocked} defaultValue={product.wholesalePrice != null ? (product.wholesalePrice / 100).toFixed(2) : ""} placeholder="—" onBlur={(event) => save(event.currentTarget)} onKeyDown={onEnter} aria-label={`Wholesale price of ${product.name}`} className={`${input} w-full py-2 text-xs`} />
                  </Quick>
                </div>
                <div className="space-y-0.5">
                  <span className="block text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">MOQ</span>
                  <Quick id={product.id} field="wholesaleMoq">
                    <input key={`m-moq-${product.id}-${product.wholesaleMoq ?? "null"}`} name="value" type="number" min="0" step="1" disabled={isLocked} defaultValue={product.wholesaleMoq ?? ""} placeholder="MOQ" onBlur={(event) => save(event.currentTarget)} onKeyDown={onEnter} aria-label={`Wholesale MOQ of ${product.name}`} className={`${input} w-full py-2 text-xs`} />
                  </Quick>
                </div>
                <div className="space-y-0.5">
                  <span className="block text-[9px] font-semibold uppercase tracking-wider text-[#9a5d52]">BADGE</span>
                  <Quick id={product.id} field="badge">
                    <input key={`m-badge-${product.id}-${product.badge}`} name="value" maxLength={40} disabled={isLocked} defaultValue={product.badge} placeholder="—" onBlur={(event) => save(event.currentTarget)} onKeyDown={onEnter} aria-label={`Badge of ${product.name}`} className={`${input} w-full py-2 text-xs`} />
                  </Quick>
                </div>
              </div>

              {showProfit && !isGuest && product.costPrice != null && (
                <div className="flex items-center justify-between rounded-lg bg-[#fdfaf8] px-2.5 py-1.5 text-[11px]">
                  <span className="font-semibold text-[#1d5634]">Profit: {currency}{((product.price - product.costPrice) / 100).toFixed(2)}</span>
                  <span className="text-[#6b5a56]">Margin: {product.price > 0 ? `${Math.round(((product.price - product.costPrice) / product.price) * 100)}%` : "—"}</span>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* Desktop: Amazon-style Manage All Inventory — 6 structured columns, zero horizontal scroll */}
      <div className="hidden overflow-x-auto rounded-b-2xl md:block">
        <table className="w-full min-w-0 table-fixed text-left text-xs">
          <colgroup>
            <col className="w-[11%]" />
            <col className="w-[27%]" />
            <col className="w-[13%]" />
            <col className="w-[16%]" />
            <col className="w-[19%]" />
            <col className="w-[14%]" />
          </colgroup>
          <thead className="sticky top-0 z-20 bg-[#faf6f4] text-[10.5px] uppercase tracking-wider text-[#9a5d52] shadow-xs">
            <tr>
              <th className="sticky top-0 z-20 bg-[#faf6f4] px-2 py-2 font-semibold">Status</th>
              <th className="sticky top-0 z-20 bg-[#faf6f4] px-2 py-2 font-semibold">
                <span className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    aria-label="Select all shown products"
                    checked={searched.length > 0 && searched.every((product) => selected.includes(product.id))}
                    onChange={() => setSelected(searched.every((product) => selected.includes(product.id)) ? [] : searched.map((product) => product.id))}
                    className="h-3.5 w-3.5 accent-[#9a5d52]"
                  />
                  Product Details
                </span>
              </th>
              <th className="sticky top-0 z-20 bg-[#faf6f4] px-2 py-2 font-semibold">Performance (30d)</th>
              <th className="sticky top-0 z-20 bg-[#faf6f4] px-2 py-2 font-semibold">Inventory</th>
              <th className="sticky top-0 z-20 bg-[#faf6f4] px-2 py-2 font-semibold">Pricing &amp; Net Margin</th>
              <th className="sticky top-0 z-20 bg-[#faf6f4] px-2 py-2 font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {searched.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-10 text-center text-[#6b5a56]">No listings match this view.</td></tr>
            )}
            {searched.map((product) => {
              const isLocked = Boolean(product.locked);
              const isActive = isActiveRow(product);
              const net = product.netPerUnit;
              const margin = product.marginPct;
              return (
                <tr key={product.id} className={`border-t align-top ${isActive ? "border-[#f1e4df] bg-white" : "border-stone-200 bg-stone-50/70"}`}>
                  {/* 1 · STATUS */}
                  <td className="px-2 py-2">
                    <span
                      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                        isActive ? "bg-[#e9f6ee] text-[#1d5634] ring-1 ring-[#a9d5b7]" : "bg-stone-200 text-stone-700 ring-1 ring-stone-300"
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${isActive ? "bg-[#1d5634]" : "bg-stone-500"}`} />
                      {isActive ? "Active" : isLocked ? "Locked" : "Inactive"}
                    </span>
                    <Quick id={product.id} field="visible">
                      <label className="mt-1.5 flex cursor-pointer items-center gap-1 text-[10px] text-[#6b5a56]" title="Quick visibility toggle">
                        <input
                          key={`vis-${product.id}-${product.visible}-${isLocked}`}
                          type="checkbox"
                          name="value"
                          value="true"
                          disabled={isLocked}
                          defaultChecked={product.visible}
                          onChange={(event) => event.currentTarget.form?.requestSubmit()}
                          aria-label={`${product.name} visible in shop`}
                          className="h-3.5 w-3.5 accent-[#9a5d52] disabled:cursor-not-allowed"
                        />
                        {product.visible ? "Live in shop" : "Hidden"}
                      </label>
                    </Quick>
                  </td>

                  {/* 2 · PRODUCT DETAILS */}
                  <td className="px-2 py-2">
                    <div className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        aria-label={`Select ${product.name}`}
                        checked={selected.includes(product.id)}
                        onChange={() => toggle(product.id)}
                        className="mt-1 h-3.5 w-3.5 shrink-0 accent-[#9a5d52]"
                      />
                      <Thumbnail
                        src={product.image}
                        alt={product.name}
                        className="h-14 w-14 shrink-0 rounded-lg bg-[#fdf0eb] object-contain p-1 ring-1 ring-[#f1e4df]"
                        placeholderClassName="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-[#fdf0eb] text-[#9a5d52] ring-1 ring-[#f1e4df]"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-[12.5px] font-semibold leading-snug text-[#2e1520]">{product.name}</p>
                        {product.nameAr && <p className="truncate text-[10.5px] text-[#6b5a56]" dir="rtl" lang="ar">{product.nameAr}</p>}
                        <p className="truncate text-[10.5px] text-[#6b5a56]">{product.brand || "Glova"} · {product.category}{product.size ? ` · ${product.size}` : ""}</p>
                        <span className="mt-1 inline-flex max-w-full items-center gap-1 rounded border border-[#dfc1b5] bg-[#fdf0eb] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#9a5d52]" title="EAN / Barcode">
                          <span className="text-[8.5px] uppercase tracking-wide text-[#6b5a56]">EAN / Barcode</span>
                          <span className="truncate">{product.barcode || "—"}</span>
                        </span>
                        {isLocked && (
                          <span className="mt-1 block text-[9.5px] font-semibold uppercase tracking-wide text-stone-500">Locked · excluded from low-stock alerts</span>
                        )}
                      </div>
                    </div>
                  </td>

                  {/* 3 · PERFORMANCE (30d) */}
                  <td className="px-2 py-2">
                    <p className="text-[12px] font-bold tabular-nums text-[#2e1520]">{currency} {(product.soldRevenue30 / 100).toFixed(2)}</p>
                    <p className="text-[9.5px] uppercase tracking-wide text-[#6b5a56]">Sales · last 30 days</p>
                    <p className="mt-1 text-[11.5px] font-semibold tabular-nums text-[#1d5634]">{product.soldUnits30} units sold</p>
                  </td>

                  {/* 4 · INVENTORY */}
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] text-[#6b5a56]">Available</span>
                      <Quick id={product.id} field="stock">
                        <input
                          key={`stock-${product.id}-${product.available ?? "null"}`}
                          name="value"
                          type="number"
                          min="0"
                          step="1"
                          disabled={isLocked}
                          defaultValue={product.available ?? ""}
                          placeholder="—"
                          onBlur={(event) => save(event.currentTarget)}
                          onKeyDown={onEnter}
                          aria-label={`Available stock of ${product.name}`}
                          title={product.warehouseLinked ? "Active warehouse units (FEFO batches)" : undefined}
                          className={`${input} w-14 px-2 py-1 text-[11px] tabular-nums ${
                            !isLocked && product.available === 0 ? "bg-[#fdecea]" : !isLocked && product.available !== null && product.available <= 10 ? "bg-[#fbf3dd]" : ""
                          }`}
                        />
                      </Quick>
                    </div>
                    <p className="mt-1 text-[10.5px] text-[#6b5a56]">
                      Reserved <b className="tabular-nums text-[#5b4310]" title="Units inside open New / Confirmed / Packing orders">{product.reserved}</b>
                    </p>
                    <p className="text-[10.5px] text-[#6b5a56]">
                      Carton Pack <b className="tabular-nums text-[#2e1520]">{product.carton ? `${product.carton} Units/Box` : "—"}</b>
                    </p>
                    {product.warehouseLinked && <span className="mt-0.5 block text-[9px] font-medium text-[#9a5d52]">WMS synced</span>}
                  </td>

                  {/* 5 · PRICING & NET MARGIN */}
                  <td className="px-2 py-2">
                    <p className="text-[9.5px] uppercase tracking-wide text-[#6b5a56]">Retail Price ({currency})</p>
                    <Quick id={product.id} field="price">
                      <input
                        key={`price-${product.id}-${product.price}`}
                        name="value"
                        type="number"
                        step="0.01"
                        min="0"
                        disabled={isLocked}
                        defaultValue={(product.price / 100).toFixed(2)}
                        onBlur={(event) => save(event.currentTarget)}
                        onKeyDown={onEnter}
                        aria-label={`Retail price of ${product.name}`}
                        className={`${input} w-20 py-1 text-[11px] tabular-nums`}
                      />
                    </Quick>
                    <p className="mt-1 text-[9.5px] uppercase tracking-wide text-[#6b5a56]">B2B Price ({currency})</p>
                    <Quick id={product.id} field="wholesalePrice">
                      <input
                        key={`ws-${product.id}-${product.b2bPrice ?? "null"}`}
                        name="value"
                        type="number"
                        step="0.01"
                        min="0"
                        disabled={isLocked}
                        defaultValue={product.b2bPrice != null ? (product.b2bPrice / 100).toFixed(2) : ""}
                        placeholder="Optional"
                        onBlur={(event) => save(event.currentTarget)}
                        onKeyDown={onEnter}
                        aria-label={`B2B wholesale price of ${product.name}`}
                        className={`${input} w-20 py-1 text-[11px] tabular-nums`}
                      />
                    </Quick>
                    {showProfit && !isGuest && (
                      <p className={`mt-1.5 text-[10.5px] font-semibold tabular-nums ${net !== null && net < 0 ? "text-[#8a2f25]" : "text-[#1d5634]"}`} title={product.costPrice != null ? `Unit cost ${currency} ${(product.costPrice / 100).toFixed(2)}` : "Set a unit cost to calculate margin"}>
                        Net Profit / Unit: {net !== null ? `${currency} ${(net / 100).toFixed(2)}` : "—"}{margin !== null ? ` · ${margin}%` : ""}
                      </p>
                    )}
                  </td>

                  {/* 6 · ACTIONS */}
                  <td className="px-2 py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <a
                        href={`/admin?tab=products&edit=${product.id}`}
                        className="inline-flex items-center rounded-full border border-[#9a5d52] bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#9a5d52] transition hover:bg-[#9a5d52] hover:text-white"
                      >
                        Edit
                      </a>
                      <button
                        type="button"
                        disabled={Boolean(lockingIds[product.id])}
                        onClick={() => void handleToggleLock(product)}
                        aria-pressed={isLocked}
                        title={isLocked ? "Locked (hidden from shop & excluded from low-stock alerts) — click to unlock" : "Lock / Freeze product (hide from storefront & exclude from low-stock alerts)"}
                        className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition disabled:opacity-50 ${
                          isLocked ? "border-stone-700 bg-stone-700 text-white hover:bg-[#2e1520]" : "border-[#dfc1b5] bg-white text-[#6b5a56] hover:border-[#9a5d52] hover:text-[#2e1520]"
                        }`}
                      >
                        {lockingIds[product.id] ? "…" : isLocked ? "Unlock" : "Lock"}
                      </button>
                      <form
                        action={deleteProduct}
                        onSubmit={(event) => {
                          if (!window.confirm(`Delete “${product.name}” from the catalog? This cannot be undone.`)) event.preventDefault();
                        }}
                      >
                        <input type="hidden" name="id" value={product.id} />
                        <button type="submit" className="inline-flex items-center rounded-full border border-[#e6a39a] bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#8a2f25] transition hover:bg-[#fdecea]">
                          Delete
                        </button>
                      </form>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Interactive Pull from Warehouse Modal */}
      {pullModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2e1520]/60 p-3 backdrop-blur-xs sm:p-4"
          onClick={closePullFromWarehouseModal}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="pull-from-warehouse-title"
            className="flex max-h-[90vh] w-[95vw] max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#dfc1b5] bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#f1e4df] px-5 py-4">
              <div>
                <h3 id="pull-from-warehouse-title" className="font-serif text-2xl italic text-[#9a5d52]">
                  Pull from Warehouse
                </h3>
                <p className="mt-0.5 text-xs text-[#6b5a56]">
                  Select active warehouse batches not yet listed in Catalog Products. Imported products sync their title, barcode, image, cost price, and live warehouse stock.
                </p>
              </div>
              <button
                type="button"
                disabled={publishing}
                onClick={closePullFromWarehouseModal}
                aria-label="Close Pull from Warehouse modal"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#dfc1b5] text-lg leading-none text-[#2e1520] transition hover:border-[#9a5d52] hover:bg-[#fdf0eb] disabled:opacity-40"
              >
                ×
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-b border-[#f1e4df] bg-[#fdfaf8] px-5 py-3">
              <input
                ref={pullSearchRef}
                value={pullQuery}
                onChange={(event) => setPullQuery(event.target.value)}
                placeholder="Search unlinked warehouse batches by title or barcode..."
                aria-label="Search unlinked warehouse batches"
                className={`${input} min-w-[220px] flex-1 py-2`}
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={selectAllUnlinked}
                  disabled={filteredUnlinkedBatches.length === 0 || publishing}
                  className={outlineBtn}
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={clearUnlinkedSelection}
                  disabled={selectedBatchIds.size === 0 || publishing}
                  className="rounded-full border border-[#dfc1b5] bg-white px-3.5 py-1.5 text-xs font-medium text-[#6b5a56] transition hover:border-[#9a5d52] hover:text-[#2e1520] disabled:opacity-40"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 divide-y divide-[#f1e4df] overflow-y-auto px-5">
              {pullLoading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-xs text-[#6b5a56]">
                  <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-[#dfc1b5] border-t-[#9a5d52]" aria-hidden="true" />
                  <span>Loading active warehouse batches…</span>
                </div>
              ) : filteredUnlinkedBatches.length === 0 ? (
                <p className="py-12 text-center text-sm text-[#6b5a56]">
                  {unlinkedBatches.length === 0
                    ? "All active warehouse batches are already linked to Catalog Products."
                    : "No unlinked warehouse batches match your search."}
                </p>
              ) : (
                filteredUnlinkedBatches.map((batch) => {
                  const checked = selectedBatchIds.has(batch.id);
                  return (
                    <label
                      key={batch.id}
                      className={`flex cursor-pointer items-center gap-3 py-2.5 transition hover:bg-[#fdfaf8] ${
                        checked ? "bg-[#fdf0eb]/50" : ""
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={publishing}
                        onChange={() => toggleBatchSelection(batch.id)}
                        className="h-4 w-4 shrink-0 accent-[#9a5d52]"
                      />
                      <Thumbnail
                        src={batch.image}
                        alt={batch.title}
                        className="h-11 w-11 min-w-[44px] shrink-0 rounded-lg border border-[#ead7cf] bg-white object-contain p-0.5"
                        placeholderClassName="flex h-11 w-11 min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-[#ead7cf] bg-white text-[#9a5d52]"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-[#2e1520]">{batch.title}</p>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-[#6b5a56]">
                          Barcode: {batch.barcode || "—"}
                          {batch.expiry ? ` · Exp: ${batch.expiry}` : ""}
                        </p>
                      </div>
                      <div className="shrink-0 text-end">
                        <span className="block tabular-nums text-xs font-bold text-[#2e1520]">
                          {batch.totalUnits.toLocaleString("en-US")} {batch.totalUnits === 1 ? "unit" : "units"}
                        </span>
                        <span className="mt-0.5 block tabular-nums text-[11px] font-medium text-[#6b5a56]">
                          Cost: {isGuest ? "—" : formatAed(batch.costPrice)}
                        </span>
                      </div>
                    </label>
                  );
                })
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#f1e4df] bg-[#fdfaf8] px-5 py-3.5">
              <span className="text-xs text-[#6b5a56]">
                <strong className="text-[#2e1520]">{selectedBatchIds.size}</strong> of {unlinkedBatches.length} unlinked active batches selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={publishing}
                  onClick={closePullFromWarehouseModal}
                  className="rounded-full border border-[#dfc1b5] bg-white px-4 py-2 text-xs font-medium text-[#4a2535] transition hover:border-[#9a5d52] disabled:opacity-40"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={selectedBatchIds.size === 0 || publishing}
                  onClick={() => void handlePublishSelected()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#2e1520] px-5 py-2 text-xs font-medium text-white transition hover:opacity-90 disabled:opacity-40"
                >
                  {publishing && (
                    <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-white/35 border-t-white" aria-hidden="true" />
                  )}
                  {publishing
                    ? `Publishing (${selectedBatchIds.size})...`
                    : `Publish Selected to Catalog (${selectedBatchIds.size})`}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
