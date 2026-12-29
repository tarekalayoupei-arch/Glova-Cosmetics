"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { Dashboard } from "@/lib/operations";
import type { WarehouseBatch } from "@/lib/warehouse-utils";
import { warehouseUnits } from "@/lib/warehouse-utils";
import type { LeadView } from "./Crm";
import type { OrderView } from "./OrdersModule";
import type { ProductRow } from "./ProductsManager";

export type OverviewProductMeta = {
  locked?: boolean;
  barcode?: string;
};

type Timeframe = "today" | "7d" | "30d" | "all";

type ChartPoint = {
  key: string;
  label: string;
  shortLabel: string;
  salesAed: number;
  units: number;
  ordersCount: number;
};

const TIMEFRAMES: { id: Timeframe; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "7d", label: "Last 7 Days" },
  { id: "30d", label: "Last 30 Days" },
  { id: "all", label: "All Time" },
];

const DUBAI_TZ = "Asia/Dubai";

function cleanImageUrl(value: string): string {
  return (value || "").replace(/#wms-(?:hidden|active)$/i, "").trim();
}

function isBatchHidden(batch: WarehouseBatch & { hidden?: boolean }): boolean {
  if (typeof batch.hidden === "boolean") return batch.hidden;
  return /#wms-hidden$/i.test(batch.image || "");
}

function formatAed(fils: number, compact = false): string {
  const aed = fils / 100;
  if (compact && Math.abs(aed) >= 100000) {
    return `AED ${(aed / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}k`;
  }
  return `AED ${aed.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function toDubaiDateKey(dateInput: Date | string): string {
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return "";
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: DUBAI_TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(d);
    const y = parts.find((p) => p.type === "year")?.value ?? "";
    const m = parts.find((p) => p.type === "month")?.value ?? "";
    const day = parts.find((p) => p.type === "day")?.value ?? "";
    if (y && m && day) return `${y}-${m}-${day}`;
  } catch {
    /* Fallback to UTC slice */
  }
  return d.toISOString().slice(0, 10);
}

function toDubaiHour(dateInput: Date | string): number {
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return 0;
  try {
    const hourStr = new Intl.DateTimeFormat("en-GB", {
      timeZone: DUBAI_TZ,
      hour: "2-digit",
      hour12: false,
    }).format(d);
    const parsed = Number(hourStr);
    return Number.isFinite(parsed) ? parsed % 24 : d.getHours();
  } catch {
    return d.getHours();
  }
}

function shiftDateKey(baseKey: string, deltaDays: number): string {
  const [y, m, d] = baseKey.split("-").map(Number);
  const utc = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  return `${utc.getUTCFullYear()}-${String(utc.getUTCMonth() + 1).padStart(2, "0")}-${String(utc.getUTCDate()).padStart(2, "0")}`;
}

function formatShortDayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return dateKey;
  const utc = new Date(Date.UTC(y, m - 1, d));
  return utc.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function formatMonthKeyLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  const utc = new Date(Date.UTC(y, m - 1, 1));
  return utc.toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });
}

function parseExpiryInfo(
  expiry: string,
  todayKey: string,
): { daysLeft: number; remainingLabel: string; severity: "expired" | "critical" | "warning" } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((expiry || "").trim());
  if (!match) return null;
  const expUtc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const [ty, tm, td] = todayKey.split("-").map(Number);
  const todayUtc = Date.UTC(ty, (tm || 1) - 1, td || 1);
  const daysLeft = Math.round((expUtc - todayUtc) / 86400000);

  // Only surface batches expiring within 8 months (<= 240 days)
  if (daysLeft > 240) return null;

  let remainingLabel: string;
  if (daysLeft < 0) {
    remainingLabel = `Expired (${Math.abs(daysLeft)}d ago)`;
  } else if (daysLeft === 0) {
    remainingLabel = "Expires today";
  } else if (daysLeft < 30) {
    remainingLabel = `${daysLeft}d left`;
  } else {
    const months = Math.floor(daysLeft / 30);
    const remDays = daysLeft % 30;
    remainingLabel = remDays > 0 ? `${months}m ${remDays}d left` : `${months}m left`;
  }

  const severity: "expired" | "critical" | "warning" =
    daysLeft < 0 ? "expired" : daysLeft < 90 ? "critical" : "warning";

  return { daysLeft, remainingLabel, severity };
}

/* ------------------------------------------------ Responsive SVG Operational Line Chart */
function OperationalLineChart({
  title,
  subtitle,
  totalLabel,
  points,
  valueKey,
  strokeColor,
  gradientId,
  formatValue,
}: {
  title: string;
  subtitle: string;
  totalLabel: string;
  points: ChartPoint[];
  valueKey: "salesAed" | "units";
  strokeColor: string;
  gradientId: string;
  formatValue: (val: number) => string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 560;
  const height = 196;
  const padLeft = 52;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const values = points.map((p) => p[valueKey]);
  const rawMax = Math.max(0, ...values);
  const niceMax =
    rawMax === 0
      ? valueKey === "salesAed"
        ? 100
        : 10
      : valueKey === "units"
        ? Math.max(4, Math.ceil(rawMax * 1.15))
        : Math.ceil((rawMax * 1.15) / 10) * 10;

  const coords = points.map((pt, idx) => {
    const x =
      points.length <= 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (points.length - 1)) * plotW;
    const y = padTop + plotH - (Math.min(pt[valueKey], niceMax) / niceMax) * plotH;
    return { x, y, pt };
  });

  const polylinePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const areaPath =
    coords.length > 0
      ? `M ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} ` +
        coords.map((c) => `L ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ") +
        ` L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : "";

  const yTicks = [0, 0.5, 1].map((ratio) => {
    const val = niceMax * ratio;
    const y = padTop + plotH - ratio * plotH;
    const label =
      valueKey === "units"
        ? String(Math.round(val))
        : val >= 1000
          ? `${(val / 1000).toFixed(1)}k`
          : String(Math.round(val));
    return { y, label };
  });

  // Pick up to 6 evenly spaced X-axis labels so 30-day charts remain crisp
  const maxXLabels = 6;
  const step = Math.max(1, Math.ceil((coords.length - 1) / (maxXLabels - 1)));
  const xTickIndices = new Set<number>();
  for (let i = 0; i < coords.length; i += step) xTickIndices.add(i);
  if (coords.length > 0) xTickIndices.add(coords.length - 1);

  const activePoint = hoverIdx !== null && coords[hoverIdx] ? coords[hoverIdx] : null;

  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-slate-50/40 p-3.5">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">{title}</h3>
          <p className="text-[11px] text-slate-500">{subtitle}</p>
        </div>
        <div className="text-right">
          {activePoint ? (
            <div>
              <span className="block tabular-nums text-sm font-bold text-slate-900">
                {formatValue(activePoint.pt[valueKey])}
              </span>
              <span className="block text-[10px] font-medium text-slate-500">
                {activePoint.pt.label}
              </span>
            </div>
          ) : (
            <strong className="tabular-nums text-sm font-bold text-slate-900">{totalLabel}</strong>
          )}
        </div>
      </div>

      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-44 w-full select-none overflow-visible"
          role="img"
          aria-label={title}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.20" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Horizontal Gridlines & Y-Axis Labels */}
          {yTicks.map((tick, i) => (
            <g key={i}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={tick.y}
                y2={tick.y}
                stroke="#e2e8f0"
                strokeDasharray={i === 0 ? undefined : "3 3"}
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={tick.y + 3.5}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-medium tabular-nums"
              >
                {tick.label}
              </text>
            </g>
          ))}

          {/* Area Fill & Primary Trend Line */}
          {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}
          {coords.length > 1 && (
            <polyline
              fill="none"
              stroke={strokeColor}
              strokeWidth="2.25"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polylinePoints}
            />
          )}

          {/* Hover Vertical Guideline */}
          {activePoint && (
            <line
              x1={activePoint.x}
              x2={activePoint.x}
              y1={padTop}
              y2={padTop + plotH}
              stroke="#94a3b8"
              strokeDasharray="2 2"
              strokeWidth="1"
            />
          )}

          {/* X-Axis Labels */}
          {coords.map((c, idx) =>
            xTickIndices.has(idx) ? (
              <text
                key={c.pt.key}
                x={c.x}
                y={height - 8}
                textAnchor={idx === 0 ? "start" : idx === coords.length - 1 ? "end" : "middle"}
                className="fill-slate-500 text-[10px] font-medium"
              >
                {c.pt.shortLabel}
              </text>
            ) : null,
          )}

          {/* Data Point Dots & Invisible Hover Columns */}
          {coords.map((c, idx) => {
            const colWidth = coords.length > 1 ? plotW / coords.length : plotW;
            const isHovered = hoverIdx === idx;
            return (
              <g key={c.pt.key}>
                {(coords.length <= 14 || isHovered || c.pt[valueKey] > 0) && (
                  <circle
                    cx={c.x}
                    cy={c.y}
                    r={isHovered ? 4.5 : 2.75}
                    fill="#ffffff"
                    stroke={strokeColor}
                    strokeWidth={isHovered ? 2.5 : 2}
                  />
                )}
                <rect
                  x={c.x - colWidth / 2}
                  y={padTop}
                  width={Math.max(12, colWidth)}
                  height={plotH}
                  fill="transparent"
                  className="cursor-crosshair"
                  onMouseEnter={() => setHoverIdx(idx)}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

/* ------------------------------------------------ Main Seller Central Operational Overview */
export default function Overview({
  stats,
  currency: _currency,
  isGuest = false,
  canViewProfit = true,
  orders = [],
  products = [],
  batches = [],
  leads = [],
  costs = {},
  productMeta = {},
}: {
  stats: Dashboard;
  currency: string;
  /** Guest preview role: every cost, valuation, profit and VAT-liability figure is redacted to "—". */
  isGuest?: boolean;
  canViewProfit?: boolean;
  orders?: OrderView[];
  products?: ProductRow[];
  batches?: (WarehouseBatch & { hidden?: boolean })[];
  leads?: LeadView[];
  costs?: Record<number, number>;
  productMeta?: Record<number, OverviewProductMeta>;
}) {
  const [timeframe, setTimeframe] = useState<Timeframe>("30d");
  const [skuFilter, setSkuFilter] = useState("");

  const todayKey = useMemo(() => toDubaiDateKey(new Date()), []);

  // Map product cost fallback from both `costs` map and active warehouse batches
  const effectiveUnitCostByProduct = useMemo(() => {
    const map: Record<number, number> = { ...costs };
    for (const batch of batches) {
      if (!isBatchHidden(batch) && batch.productId > 0 && batch.costPrice != null && map[batch.productId] == null) {
        map[batch.productId] = batch.costPrice;
      }
    }
    return map;
  }, [costs, batches]);

  const barcodeByProduct = useMemo(() => {
    const map: Record<number, string> = {};
    for (const [idStr, meta] of Object.entries(productMeta)) {
      const id = Number(idStr);
      if (id > 0 && meta?.barcode) map[id] = meta.barcode;
    }
    for (const batch of batches) {
      if (batch.productId > 0 && batch.barcode && !map[batch.productId]) {
        map[batch.productId] = batch.barcode;
      }
    }
    return map;
  }, [productMeta, batches]);

  /* ---------------- 1. Top 6-Card Executive KPI Metrics ---------------- */
  const kpis = useMemo(() => {
    const nonCanceledOrders = orders.filter((o) => o.status !== "cancelled");

    // Card 1: Today's Sales
    const todaysOrders = nonCanceledOrders.filter((o) => toDubaiDateKey(o.createdAt) === todayKey);
    const todaySalesFils = todaysOrders.reduce((sum, o) => sum + o.total, 0);
    const todayUnits = todaysOrders.reduce(
      (sum, o) => sum + o.items.reduce((s, line) => s + line.qty, 0),
      0,
    );

    // Card 2: Active Unlocked Products vs Total Catalog Products
    const totalProducts = products.length || stats.skus;
    const activeUnlockedProducts =
      products.length > 0
        ? products.filter((p) => !productMeta[p.id]?.locked && p.visible).length
        : stats.skus;
    const lockedProductsCount = products.filter((p) => Boolean(productMeta[p.id]?.locked)).length;

    // Card 3: Active (!hidden) Warehouse Inventory Valuation
    const activeBatches = batches.filter((b) => !isBatchHidden(b));
    const warehouseValuationFils = activeBatches.reduce((sum, batch) => {
      const unitCost = batch.costPrice ?? effectiveUnitCostByProduct[batch.productId] ?? 0;
      return sum + warehouseUnits(batch) * unitCost;
    }, 0);
    const warehouseTotalUnits = activeBatches.reduce((sum, b) => sum + warehouseUnits(b), 0);

    // Card 4: Open Orders (pending / confirmed / packing / out)
    const openOrdersList = orders.filter(
      (o) => o.status === "new" || o.status === "confirmed" || o.status === "packing" || o.status === "out",
    );
    const newUnconfirmedCount = orders.filter((o) => o.status === "new").length;
    const inTransitCount = orders.filter((o) => o.status === "packing" || o.status === "out").length;

    // Card 5: Active B2B Leads (non-ignored)
    const activeB2bLeads = leads.filter((l) => l.stage !== "ignored");
    const unreadB2bLeads = activeB2bLeads.filter((l) => l.stage === "new").length;

    // Card 6: Net Profit & UAE 5% VAT across active non-canceled orders
    const allActiveRevenueFils =
      orders.length > 0 ? nonCanceledOrders.reduce((sum, o) => sum + o.total, 0) : stats.revenue;
    const totalVatFils = Math.round(allActiveRevenueFils - allActiveRevenueFils / 1.05);
    const totalCogsFils = nonCanceledOrders.reduce(
      (sum, o) =>
        sum +
        o.items.reduce(
          (lineSum, line) => lineSum + (effectiveUnitCostByProduct[line.id] ?? 0) * line.qty,
          0,
        ),
      0,
    );
    const estimatedNetProfitFils =
      orders.length > 0 ? Math.round(allActiveRevenueFils / 1.05 - totalCogsFils) : stats.netProfit;

    return {
      todaySalesFils,
      todaysOrderCount: todaysOrders.length,
      todayUnits,
      activeUnlockedProducts,
      totalProducts,
      lockedProductsCount,
      warehouseValuationFils,
      activeBatchesCount: activeBatches.length,
      warehouseTotalUnits,
      openOrdersCount: openOrdersList.length,
      newUnconfirmedCount,
      inTransitCount,
      activeLeadsCount: leads.length > 0 ? activeB2bLeads.length : stats.newLeads,
      unreadB2bLeads,
      estimatedNetProfitFils,
      totalVatFils,
    };
  }, [orders, products, batches, leads, productMeta, effectiveUnitCostByProduct, stats, todayKey]);

  /* ---------------- 3. Sales & Units Timeframe + SKU Analytics ---------------- */
  const analytics = useMemo(() => {
    const query = skuFilter.trim().toLowerCase();
    const minDateKey =
      timeframe === "today"
        ? todayKey
        : timeframe === "7d"
          ? shiftDateKey(todayKey, -6)
          : timeframe === "30d"
            ? shiftDateKey(todayKey, -29)
            : "";

    const validOrders = orders.filter((o) => {
      if (o.status === "cancelled") return false;
      const dKey = toDubaiDateKey(o.createdAt);
      if (minDateKey && dKey < minDateKey) return false;
      if (timeframe === "today" && dKey !== todayKey) return false;
      return true;
    });

    const lineMatchesQuery = (line: OrderView["items"][number]): boolean => {
      if (!query) return true;
      const code = barcodeByProduct[line.id] || "";
      const hay = `${line.brand} ${line.name} ${line.size} sku-${line.id} ${line.id} ${code}`.toLowerCase();
      return hay.includes(query);
    };

    let orderedSalesFils = 0;
    let unitsOrdered = 0;
    let totalCogsFils = 0;
    let matchedOrderCount = 0;

    // Build chart buckets
    const bucketMap = new Map<string, ChartPoint>();
    const orderedKeys: string[] = [];

    if (timeframe === "today") {
      for (let h = 0; h < 24; h += 3) {
        const key = String(h).padStart(2, "0");
        const label = `${key}:00–${String(h + 2).padStart(2, "0")}:59`;
        const shortLabel = `${key}:00`;
        orderedKeys.push(key);
        bucketMap.set(key, { key, label, shortLabel, salesAed: 0, units: 0, ordersCount: 0 });
      }
    } else if (timeframe === "7d" || timeframe === "30d") {
      const span = timeframe === "7d" ? 7 : 30;
      for (let offset = -(span - 1); offset <= 0; offset += 1) {
        const key = shiftDateKey(todayKey, offset);
        const label = formatShortDayLabel(key);
        orderedKeys.push(key);
        bucketMap.set(key, { key, label, shortLabel: label, salesAed: 0, units: 0, ordersCount: 0 });
      }
    } else {
      // All Time: build monthly series covering at least the last 6 months up to today
      const [ty, tm] = todayKey.split("-").map(Number);
      let earliestMonthIdx = ty * 12 + (tm - 1) - 5;
      for (const ord of validOrders) {
        const dk = toDubaiDateKey(ord.createdAt);
        const [oy, om] = dk.split("-").map(Number);
        if (oy && om) {
          earliestMonthIdx = Math.min(earliestMonthIdx, oy * 12 + (om - 1));
        }
      }
      const currentMonthIdx = ty * 12 + (tm - 1);
      for (let mIdx = earliestMonthIdx; mIdx <= currentMonthIdx; mIdx += 1) {
        const y = Math.floor(mIdx / 12);
        const m = (mIdx % 12) + 1;
        const key = `${y}-${String(m).padStart(2, "0")}`;
        const label = formatMonthKeyLabel(key);
        orderedKeys.push(key);
        bucketMap.set(key, { key, label, shortLabel: label, salesAed: 0, units: 0, ordersCount: 0 });
      }
    }

    for (const order of validOrders) {
      const matchingLines = order.items.filter(lineMatchesQuery);
      if (query && matchingLines.length === 0) continue;

      const orderSalesFils = query
        ? matchingLines.reduce((sum, line) => sum + line.price * line.qty, 0)
        : order.total;
      const orderUnits = (query ? matchingLines : order.items).reduce((sum, line) => sum + line.qty, 0);
      const orderCogsFils = (query ? matchingLines : order.items).reduce(
        (sum, line) => sum + (effectiveUnitCostByProduct[line.id] ?? 0) * line.qty,
        0,
      );

      orderedSalesFils += orderSalesFils;
      unitsOrdered += orderUnits;
      totalCogsFils += orderCogsFils;
      matchedOrderCount += 1;

      const dKey = toDubaiDateKey(order.createdAt);
      const bucketKey =
        timeframe === "today"
          ? String(Math.floor(toDubaiHour(order.createdAt) / 3) * 3).padStart(2, "0")
          : timeframe === "all"
            ? dKey.slice(0, 7)
            : dKey;

      const bucket = bucketMap.get(bucketKey);
      if (bucket) {
        bucket.salesAed = Number((bucket.salesAed + orderSalesFils / 100).toFixed(2));
        bucket.units += orderUnits;
        bucket.ordersCount += 1;
      }
    }

    const vatLiabilityFils = Math.round(orderedSalesFils - orderedSalesFils / 1.05);
    const grossProfitFils = Math.round(orderedSalesFils / 1.05 - totalCogsFils);
    const series = orderedKeys.map((k) => bucketMap.get(k)!).filter(Boolean);

    return {
      orderedSalesFils,
      unitsOrdered,
      grossProfitFils,
      vatLiabilityFils,
      matchedOrderCount,
      series,
    };
  }, [orders, timeframe, skuFilter, todayKey, barcodeByProduct, effectiveUnitCostByProduct]);

  /* ---------------- 4. Orders Breakdown + FEFO Expiry Radar ---------------- */
  const orderBreakdown = useMemo(() => {
    const pendingNew = orders.filter((o) => o.status === "new" || o.status === "confirmed").length;
    const pendingFulfillment = orders.filter((o) => o.status === "packing" || o.status === "out").length;
    const pendingTotal = pendingNew + pendingFulfillment;
    const completed = orders.filter((o) => o.status === "delivered").length;
    const canceled = orders.filter((o) => o.status === "cancelled").length;
    return {
      pendingTotal,
      pendingNew,
      pendingFulfillment,
      completed,
      canceled,
      total: orders.length,
    };
  }, [orders]);

  const fefoExpiringBatches = useMemo(() => {
    const productImgById = new Map<number, string>(products.map((p) => [p.id, p.image]));
    return batches
      .filter((b) => !isBatchHidden(b) && warehouseUnits(b) > 0 && Boolean((b.expiry || "").trim()))
      .map((batch) => {
        const expInfo = parseExpiryInfo(batch.expiry, todayKey);
        if (!expInfo) return null;
        return {
          batch,
          units: warehouseUnits(batch),
          image: cleanImageUrl(batch.image) || cleanImageUrl(productImgById.get(batch.productId) || ""),
          ...expInfo,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [batches, products, todayKey]);

  const pendingB2bLeads = useMemo(
    () =>
      leads
        .filter((l) => l.stage === "new" || l.stage === "contacted" || l.stage === "quoted")
        .slice(0, 5),
    [leads],
  );

  return (
    <div className="space-y-4 text-slate-900">
      {/* Compact Operational Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Operations &amp; Seller Central Overview
          </h1>
          <p className="text-xs text-slate-500">
            Real-time UAE storefront sales, warehouse valuation, FEFO expiry radar &amp; B2B wholesale pipeline
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-slate-600 shadow-2xs">
          <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
          <span>Dubai GST · {todayKey}</span>
        </span>
      </div>

      {/* 1. Top 6-Card Executive KPI Strip */}
      <section aria-label="Key operational metrics" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {/* Card 1: Today's Sales (Active Blue Top Accent) */}
        <div className="rounded-xl border border-slate-200 border-t-[3px] border-t-[#0284c7] bg-white p-3.5 shadow-2xs">
          <p className="truncate text-[11px] font-bold uppercase tracking-wider text-[#0284c7]">
            Today&apos;s Sales
          </p>
          <p className="mt-1.5 tabular-nums text-lg font-bold text-slate-900 sm:text-xl">
            {formatAed(kpis.todaySalesFils)}
          </p>
          <p className="mt-1 truncate text-[11px] text-slate-500">
            {kpis.todaysOrderCount} {kpis.todaysOrderCount === 1 ? "order" : "orders"} · {kpis.todayUnits} units today
          </p>
        </div>

        {/* Card 2: Active Products */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
          <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Active Products
          </p>
          <p className="mt-1.5 tabular-nums text-lg font-bold text-slate-900 sm:text-xl">
            {kpis.activeUnlockedProducts} <span className="text-sm font-medium text-slate-400">/ {kpis.totalProducts}</span>
          </p>
          <p className="mt-1 truncate text-[11px] text-slate-500">
            {kpis.lockedProductsCount > 0
              ? `${kpis.lockedProductsCount} locked · unlocked SKUs`
              : "Active unlocked catalog SKUs"}
          </p>
        </div>

        {/* Card 3: Warehouse Value */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
          <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Warehouse Value
          </p>
          <p className="mt-1.5 tabular-nums text-lg font-bold text-slate-900 sm:text-xl">
            {isGuest ? "—" : formatAed(kpis.warehouseValuationFils, true)}
          </p>
          <p className="mt-1 truncate text-[11px] text-slate-500">
            {kpis.warehouseTotalUnits.toLocaleString("en-US")} active units ({kpis.activeBatchesCount} lots)
          </p>
        </div>

        {/* Card 4: Open Orders */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
          <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Open Orders
          </p>
          <p className="mt-1.5 tabular-nums text-lg font-bold text-slate-900 sm:text-xl">
            {kpis.openOrdersCount}
          </p>
          <p className="mt-1 truncate text-[11px] text-slate-500">
            {kpis.newUnconfirmedCount} new · {kpis.inTransitCount} in fulfillment
          </p>
        </div>

        {/* Card 5: Active B2B Leads */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
          <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Active B2B Leads
          </p>
          <p className="mt-1.5 tabular-nums text-lg font-bold text-slate-900 sm:text-xl">
            {kpis.activeLeadsCount}
          </p>
          <p className="mt-1 truncate text-[11px] text-slate-500">
            {kpis.unreadB2bLeads > 0 ? `${kpis.unreadB2bLeads} new unread enquiries` : "Non-ignored wholesale leads"}
          </p>
        </div>

        {/* Card 6: Net Profit & 5% VAT */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
          <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Net Profit &amp; 5% VAT
          </p>
          <p className="mt-1.5 tabular-nums text-lg font-bold text-emerald-700 sm:text-xl">
            {isGuest ? "—" : canViewProfit ? formatAed(kpis.estimatedNetProfitFils, true) : formatAed(kpis.totalVatFils, true)}
          </p>
          <p className="mt-1 truncate tabular-nums text-[11px] font-medium text-slate-500">
            UAE 5% VAT: {isGuest ? "—" : formatAed(kpis.totalVatFils)}
          </p>
        </div>
      </section>

      {/* 2. Compact Quick-Action Bar */}
      <nav aria-label="Quick operational actions" className="flex flex-wrap items-center gap-2">
        <Link
          href="/admin?tab=products"
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 shadow-2xs transition hover:border-[#0284c7] hover:bg-sky-50/60 hover:text-[#0284c7]"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12v9M4 7.5l8 4.5 8-4.5" />
          </svg>
          <span>Manage Products</span>
        </Link>

        <Link
          href="/admin?tab=warehouse"
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 shadow-2xs transition hover:border-[#0284c7] hover:bg-sky-50/60 hover:text-[#0284c7]"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 9h18v11H3zM7 9V5h10v4M7 13h4M7 16h7" />
          </svg>
          <span>Warehouse Inventory</span>
        </Link>

        <Link
          href="/admin?tab=wholesale"
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 shadow-2xs transition hover:border-[#0284c7] hover:bg-sky-50/60 hover:text-[#0284c7]"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h10M17 16l3 3-3 3" />
          </svg>
          <span>B2B Rate Card</span>
        </Link>

        <Link
          href="/admin?tab=orders"
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 shadow-2xs transition hover:border-[#0284c7] hover:bg-sky-50/60 hover:text-[#0284c7]"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 8h16v12H4zM4 8l2-4h12l2 4M10 12h4" />
          </svg>
          <span>Manage Orders</span>
        </Link>
      </nav>

      {/* 3. Main Sales & Units Analytics Card */}
      <section
        aria-labelledby="sales-units-heading"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5"
      >
        {/* Analytics Header: Timeframe Selector + Quick Product/SKU Filter */}
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 id="sales-units-heading" className="text-base font-bold text-slate-900">
              Sales &amp; Units Snapshot
            </h2>
            <p className="text-xs text-slate-500">
              {analytics.matchedOrderCount} non-canceled {analytics.matchedOrderCount === 1 ? "order" : "orders"} in selected window
              {skuFilter.trim() ? ` matching "${skuFilter.trim()}"` : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Analytics timeframe"
              className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-0.5"
            >
              {TIMEFRAMES.map((tf) => {
                const active = timeframe === tf.id;
                return (
                  <button
                    key={tf.id}
                    type="button"
                    onClick={() => setTimeframe(tf.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "bg-[#0f172a] text-white shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {tf.label}
                  </button>
                );
              })}
            </div>

            <div className="relative min-w-[210px] flex-1 sm:w-64 sm:flex-none">
              <input
                value={skuFilter}
                onChange={(e) => setSkuFilter(e.target.value)}
                placeholder="Filter by product, brand, SKU…"
                aria-label="Filter sales analytics by product or SKU"
                className="w-full rounded-xl border border-slate-300 bg-white py-1.5 pl-3 pr-7 text-xs text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-[#0284c7] focus:ring-2 focus:ring-[#0284c7]/15"
              />
              {skuFilter && (
                <button
                  type="button"
                  onClick={() => setSkuFilter("")}
                  aria-label="Clear SKU filter"
                  className="absolute inset-y-0 right-2 flex items-center text-sm text-slate-400 hover:text-slate-700"
                >
                  ×
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Summary 4-Metric Strip */}
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5">
            <span className="block text-[11px] font-semibold text-slate-500">
              Ordered Product Sales (AED)
            </span>
            <strong className="mt-1 block tabular-nums text-base font-bold text-slate-900 sm:text-lg">
              {formatAed(analytics.orderedSalesFils)}
            </strong>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5">
            <span className="block text-[11px] font-semibold text-slate-500">
              Units Ordered
            </span>
            <strong className="mt-1 block tabular-nums text-base font-bold text-slate-900 sm:text-lg">
              {analytics.unitsOrdered.toLocaleString("en-US")}
            </strong>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5">
            <span className="block text-[11px] font-semibold text-slate-500">
              Estimated Gross Profit (AED)
            </span>
            <strong className="mt-1 block tabular-nums text-base font-bold text-emerald-700 sm:text-lg">
              {isGuest ? "—" : canViewProfit ? formatAed(analytics.grossProfitFils) : "Restricted"}
            </strong>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5">
            <span className="block text-[11px] font-semibold text-slate-500">
              UAE 5% VAT Liability (AED)
            </span>
            <strong className="mt-1 block tabular-nums text-base font-bold text-slate-900 sm:text-lg">
              {isGuest ? "—" : formatAed(analytics.vatLiabilityFils)}
            </strong>
          </div>
        </div>

        {/* Dual Side-by-Side Responsive SVG Line Charts */}
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <OperationalLineChart
            title="Product Sales (AED)"
            subtitle="Gross ordered revenue (incl. VAT)"
            totalLabel={formatAed(analytics.orderedSalesFils)}
            points={analytics.series}
            valueKey="salesAed"
            strokeColor="#0284c7"
            gradientId="seller-sales-grad"
            formatValue={(val) =>
              `AED ${val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            }
          />

          <OperationalLineChart
            title="Units Ordered"
            subtitle="Total item units across matching orders"
            totalLabel={`${analytics.unitsOrdered.toLocaleString("en-US")} units`}
            points={analytics.series}
            valueKey="units"
            strokeColor="#d97706"
            gradientId="seller-units-grad"
            formatValue={(val) => `${Math.round(val).toLocaleString("en-US")} units`}
          />
        </div>
      </section>

      {/* 4. Bottom Two-Column Split: Orders Breakdown + FEFO Expiry Radar & Alerts */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left Card: Orders Breakdown */}
        <section
          aria-labelledby="orders-breakdown-heading"
          className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5 lg:col-span-5"
        >
          <div>
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 id="orders-breakdown-heading" className="text-base font-bold text-slate-900">
                  Orders
                </h2>
                <p className="text-xs text-slate-500">
                  Fulfillment pipeline status across {orderBreakdown.total} total orders
                </p>
              </div>
              <Link
                href="/admin?tab=orders"
                className="text-xs font-semibold text-[#0284c7] transition hover:text-sky-800 hover:underline"
              >
                Manage Orders →
              </Link>
            </div>

            <div className="mt-3 divide-y divide-slate-100">
              {/* Row 1: Pending */}
              <div className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-500" aria-hidden="true" />
                    <span className="text-sm font-semibold text-slate-800">Pending</span>
                  </div>
                  <p className="mt-0.5 pl-4.5 text-[11px] text-slate-500">
                    {orderBreakdown.pendingNew} awaiting pick &amp; pack · {orderBreakdown.pendingFulfillment} packing / in transit
                  </p>
                </div>
                <Link
                  href="/admin?tab=orders"
                  className="rounded-lg bg-amber-50 px-3 py-1 tabular-nums text-sm font-bold text-amber-800 ring-1 ring-amber-200/80 transition hover:bg-amber-100"
                >
                  {orderBreakdown.pendingTotal}
                </Link>
              </div>

              {/* Row 2: Completed / Delivered */}
              <div className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" aria-hidden="true" />
                    <span className="text-sm font-semibold text-slate-800">Completed / Delivered</span>
                  </div>
                  <p className="mt-0.5 pl-4.5 text-[11px] text-slate-500">
                    Fulfilled orders ({stats.fulfillment}% fulfillment rate)
                  </p>
                </div>
                <span className="rounded-lg bg-emerald-50 px-3 py-1 tabular-nums text-sm font-bold text-emerald-800 ring-1 ring-emerald-200/80">
                  {orderBreakdown.completed}
                </span>
              </div>

              {/* Row 3: Canceled */}
              <div className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-400" aria-hidden="true" />
                    <span className="text-sm font-semibold text-slate-800">Canceled</span>
                  </div>
                  <p className="mt-0.5 pl-4.5 text-[11px] text-slate-500">
                    Excluded from sales, VAT &amp; net profit totals
                  </p>
                </div>
                <span className="rounded-lg bg-slate-100 px-3 py-1 tabular-nums text-sm font-bold text-slate-700 ring-1 ring-slate-200">
                  {orderBreakdown.canceled}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-xs">
            <span className="text-slate-600">
              Payment mix: <strong>{stats.card} Card</strong> · <strong>{stats.cod} COD</strong>
            </span>
            <Link
              href="/admin?tab=orders"
              className="font-semibold text-[#0284c7] hover:underline"
            >
              Manage Orders →
            </Link>
          </div>
        </section>

        {/* Right Card: FEFO Expiry Radar & Operational Alerts */}
        <section
          aria-labelledby="fefo-radar-heading"
          className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5 lg:col-span-7"
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 id="fefo-radar-heading" className="text-base font-bold text-slate-900">
                  FEFO Expiry Radar &amp; Alerts
                </h2>
                <p className="text-xs text-slate-500">
                  Active warehouse batches expiring within 8 months (soonest-first) &amp; open B2B enquiries
                </p>
              </div>
              <Link
                href="/admin?tab=warehouse"
                className="text-xs font-semibold text-[#0284c7] transition hover:text-sky-800 hover:underline"
              >
                View Warehouse →
              </Link>
            </div>

            {/* Part A: Active Batches Expiring Within 8 Months */}
            <div className="mt-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Expiring Batches (≤ 8 Months)
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    fefoExpiringBatches.length > 0
                      ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                      : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                  }`}
                >
                  {fefoExpiringBatches.length === 0
                    ? "✓ All active batches > 8m"
                    : `${fefoExpiringBatches.length} ${fefoExpiringBatches.length === 1 ? "batch" : "batches"} flagged`}
                </span>
              </div>

              {fefoExpiringBatches.length === 0 ? (
                <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/50 px-3.5 py-3 text-xs text-emerald-800">
                  No active warehouse batches are expiring within the next 8 months.
                </div>
              ) : (
                <div className="max-h-52 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                  {fefoExpiringBatches.slice(0, 8).map((item) => {
                    const badgeStyle =
                      item.severity === "expired" || item.severity === "critical"
                        ? "bg-red-50 text-red-800 ring-1 ring-red-200"
                        : "bg-amber-50 text-amber-800 ring-1 ring-amber-200";
                    return (
                      <div
                        key={item.batch.id}
                        className="flex items-center gap-3 bg-white px-3 py-2 text-xs transition hover:bg-slate-50/80"
                      >
                        {item.image ? (
                          <img
                            src={item.image}
                            alt=""
                            className="h-9 w-9 min-w-[36px] shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-0.5"
                          />
                        ) : (
                          <span className="flex h-9 w-9 min-w-[36px] shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[9px] font-semibold text-slate-400">
                            LOT
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-slate-900">{item.batch.title}</p>
                          <p className="truncate font-mono text-[11px] text-slate-500">
                            {item.batch.barcode} · {item.units.toLocaleString("en-US")} units · Exp: {item.batch.expiry}
                          </p>
                        </div>
                        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badgeStyle}`}>
                          {item.remainingLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Part B: Pending B2B Wholesale Inquiries */}
            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Pending B2B &amp; Partner Inquiries
                </span>
                <Link
                  href="/admin?tab=crm"
                  className="text-[11px] font-semibold text-[#0284c7] hover:underline"
                >
                  Open CRM ({pendingB2bLeads.length}) →
                </Link>
              </div>

              {pendingB2bLeads.length === 0 ? (
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5 text-xs text-slate-500">
                  No pending B2B inquiries awaiting follow-up.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {pendingB2bLeads.map((lead) => (
                    <Link
                      key={lead.id}
                      href={`/admin?tab=crm&q=${encodeURIComponent(lead.company || lead.name)}`}
                      className="flex items-center justify-between gap-3 bg-white px-3 py-2 text-xs transition hover:bg-slate-50"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-slate-900">
                          {lead.company || lead.name}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">{lead.subject}</p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                          lead.stage === "new"
                            ? "bg-sky-50 text-[#0284c7] ring-1 ring-sky-200"
                            : "bg-slate-100 text-slate-700 ring-1 ring-slate-200"
                        }`}
                      >
                        {lead.stage === "new" ? "New Lead" : lead.stage === "quoted" ? "Quoted" : "Contacted"}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-xs">
            <span className="text-slate-600">
              Hidden / locked warehouse rows are automatically excluded from FEFO alerts
            </span>
            <Link
              href="/admin?tab=warehouse"
              className="shrink-0 font-semibold text-[#0284c7] hover:underline"
            >
              View Warehouse →
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
