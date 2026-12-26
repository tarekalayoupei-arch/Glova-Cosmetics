"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  completeCourierDelivery,
  courierLogout,
  courierPinLogin,
  getCourierOutForDeliveryOrders,
  recordDriverPickupScan,
  reportCourierDeliveryAttempt,
} from "@/app/admin/actions";
import type { CourierOrderCard } from "@/app/admin/actions";

type DetectedCode = { rawValue?: string };
type BrowserBarcodeDetector = {
  detect: (source: ImageBitmapSource) => Promise<DetectedCode[]>;
};
type BrowserBarcodeDetectorCtor = {
  new (options?: { formats?: string[] }): BrowserBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
};

const SCAN_FORMATS = ["code_39", "code_128", "qr_code", "ean_13", "ean_8", "upc_a", "itf"];

function getDetectorCtor(): BrowserBarcodeDetectorCtor | null {
  if (typeof window === "undefined") return null;
  return (window as Window & { BarcodeDetector?: BrowserBarcodeDetectorCtor }).BarcodeDetector ?? null;
}

async function createScannerDetector(Ctor: BrowserBarcodeDetectorCtor): Promise<BrowserBarcodeDetector> {
  try {
    if (typeof Ctor.getSupportedFormats === "function") {
      const supported = await Ctor.getSupportedFormats();
      const valid = SCAN_FORMATS.filter((f) => supported.includes(f));
      if (valid.length > 0) return new Ctor({ formats: valid });
    }
    return new Ctor({ formats: SCAN_FORMATS });
  } catch {
    return new Ctor();
  }
}

async function decodeWaybillFromPhoto(file: File): Promise<{ value: string | null; unsupported: boolean }> {
  const Ctor = getDetectorCtor();
  if (!Ctor) return { value: null, unsupported: true };
  const detector = await createScannerDetector(Ctor);
  const bitmap = await createImageBitmap(file);
  try {
    const direct = await detector.detect(bitmap);
    const hit1 = direct.find((d) => d.rawValue?.trim())?.rawValue?.trim();
    if (hit1) return { value: hit1, unsupported: false };

    if (bitmap.width > 64 && bitmap.height > 64) {
      const canvas = document.createElement("canvas");
      const scale = Math.min(1.5, 1600 / bitmap.width);
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.filter = "grayscale(100%) contrast(170%)";
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const enhanced = await detector.detect(canvas);
        const hit2 = enhanced.find((d) => d.rawValue?.trim())?.rawValue?.trim();
        if (hit2) return { value: hit2, unsupported: false };
      }
    }
    return { value: null, unsupported: false };
  } finally {
    bitmap.close?.();
  }
}

async function compressPodPhotoToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const maxDim = 840;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height, 1));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable");
    ctx.drawImage(bitmap, 0, 0, width, height);
    return canvas.toDataURL("image/jpeg", 0.78);
  } finally {
    bitmap.close?.();
  }
}

function normalizeWaybill(value: string): string {
  return (value || "").trim().toUpperCase().replace(/\s+/g, "");
}

function formatAed(fils: number): string {
  return `AED ${(fils / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

type OrderStepState = {
  waybillInput: string;
  verifiedWaybill: string;
  cashCollected: boolean;
  cardMode: "otp" | "leave_at_door";
  otp: string;
  podPhoto: string;
  podGps: string;
  podTimestamp: string;
  gpsLoading: boolean;
  gpsError: string;
  rescheduleOpen: boolean;
  rescheduleReason: string;
  submitting: boolean;
  error: string;
};

type CompletedReceipt = {
  orderId: number;
  waybill: string;
  customerName: string;
  payment: "card" | "cod";
  totalFils: number;
  whatsappUrl: string;
};

const DEFAULT_STEP_STATE: OrderStepState = {
  waybillInput: "",
  verifiedWaybill: "",
  cashCollected: false,
  cardMode: "otp",
  otp: "",
  podPhoto: "",
  podGps: "",
  podTimestamp: "",
  gpsLoading: false,
  gpsError: "",
  rescheduleOpen: false,
  rescheduleReason: "Customer not answering phone — reschedule requested",
  submitting: false,
  error: "",
};

const RESCHEDULE_PRESETS = [
  "Customer not answering phone — reschedule requested",
  "Customer requested delivery tomorrow",
  "Building security / address inaccessible",
];

export default function CourierPortalClient({
  initialAuthorized,
  initialOrders,
  initialDriverId = "",
  initialDriverName = "",
}: {
  initialAuthorized: boolean;
  initialOrders: CourierOrderCard[];
  initialDriverId?: string;
  initialDriverName?: string;
}) {
  const [authorized, setAuthorized] = useState(initialAuthorized);
  const [driverId, setDriverId] = useState(initialDriverId);
  const [driverName, setDriverName] = useState(initialDriverName);
  const [pin, setPin] = useState("");
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState("");

  const [orders, setOrders] = useState<CourierOrderCard[]>(initialOrders);
  const [refreshing, setRefreshing] = useState(false);
  const [stepByOrder, setStepByOrder] = useState<Record<number, OrderStepState>>({});
  const [completedReceipts, setCompletedReceipts] = useState<CompletedReceipt[]>([]);
  const manifestTotal = orders.length;
  const scannedPickups = orders.filter((o) => o.driverPickedUpAt && !Number.isNaN(Date.parse(o.driverPickedUpAt))).length;
  const allPickupsMatched = manifestTotal > 0 && scannedPickups >= manifestTotal;
  const pendingPickups = Math.max(0, manifestTotal - scannedPickups);
  const [bannerNotice, setBannerNotice] = useState("");

  // Live video barcode scanner modal state ("pickup" = mandatory warehouse handover scan mode)
  const [liveScanForOrder, setLiveScanForOrder] = useState<number | "any" | "pickup" | null>(null);
  const [liveScanError, setLiveScanError] = useState("");
  const [pickupBusy, setPickupBusy] = useState(false);
  const [pickupInput, setPickupInput] = useState("");
  const lastPickupScanRef = useRef<string>("");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | undefined>(undefined);

  const stopLiveCamera = useCallback(() => {
    if (scanTimerRef.current !== undefined) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = undefined;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  function getOrderState(orderId: number): OrderStepState {
    return stepByOrder[orderId] ?? DEFAULT_STEP_STATE;
  }

  function patchOrderState(orderId: number, patch: Partial<OrderStepState>) {
    setStepByOrder((prev) => ({
      ...prev,
      [orderId]: { ...(prev[orderId] ?? DEFAULT_STEP_STATE), ...patch },
    }));
  }

  const refreshActiveDeliveries = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await getCourierOutForDeliveryOrders();
      if (!res.authorized) {
        setAuthorized(false);
        setOrders([]);
        return;
      }
      setAuthorized(true);
      setDriverId(res.driverId);
      setDriverName(res.driverName);
      setOrders(res.orders);
    } finally {
      setRefreshing(false);
    }
  }, []);

  async function handlePinSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pinBusy || !pin.trim()) return;
    setPinBusy(true);
    setPinError("");
    try {
      const res = await courierPinLogin(pin);
      if (!res.ok) {
        setPinError(res.error || "Invalid Driver PIN. Please check with Glova Dispatch.");
        return;
      }
      setDriverId(res.driverId || "");
      setDriverName(res.driverName || "");
      setPin("");
      await refreshActiveDeliveries();
    } finally {
      setPinBusy(false);
    }
  }

  async function handleSignOut() {
    stopLiveCamera();
    await courierLogout();
    setAuthorized(false);
    setOrders([]);
    setDriverName("");
    setDriverId("");
  }

  const applyScannedWaybill = useCallback(
    (rawScanned: string, targetOrderId: number | "any" | "pickup") => {
      const normalized = normalizeWaybill(rawScanned);
      if (!normalized) return;

      if (targetOrderId === "pickup") {
        setPickupBusy(true);
        void recordDriverPickupScan({ waybill: normalized })
          .then((res) => {
            if (!res.ok) {
              setBannerNotice(`⚠ ${res.error || "Pickup scan rejected — check the parcel barcode."}`);
              window.setTimeout(() => setBannerNotice(""), 4500);
              return;
            }
            if (typeof navigator.vibrate === "function") navigator.vibrate(60);
            setOrders(res.orders);
            setBannerNotice(
              res.already
                ? `↻ ${res.waybill} was already verified at pickup — ${res.scannedCount} / ${res.manifestTotal} scanned`
                : `✓ Verified at pickup — ${res.scannedCount} / ${res.manifestTotal} parcels scanned`,
            );
            window.setTimeout(() => setBannerNotice(""), 4500);
          })
          .catch(() => {
            setBannerNotice("⚠ Network error — the pickup scan was not recorded.");
            window.setTimeout(() => setBannerNotice(""), 4500);
          })
          .finally(() => setPickupBusy(false));
        return;
      }

      if (targetOrderId === "any") {
        const matched = orders.find((o) => normalizeWaybill(o.waybill) === normalized);
        if (matched) {
          patchOrderState(matched.id, {
            waybillInput: matched.waybill,
            verifiedWaybill: matched.waybill,
            error: "",
          });
          setBannerNotice(`✓ Package ${matched.waybill} verified — Step 2 unlocked`);
          window.setTimeout(() => setBannerNotice(""), 3000);
          window.requestAnimationFrame(() => {
            document.getElementById(`courier-order-${matched.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
          });
        } else {
          setBannerNotice(`⚠ Scanned barcode "${normalized}" is not in your Out for Delivery list.`);
          window.setTimeout(() => setBannerNotice(""), 4000);
        }
        return;
      }

      const target = orders.find((o) => o.id === targetOrderId);
      if (!target) return;

      if (normalizeWaybill(target.waybill) === normalized) {
        patchOrderState(target.id, {
          waybillInput: target.waybill,
          verifiedWaybill: target.waybill,
          error: "",
        });
      } else {
        patchOrderState(target.id, {
          waybillInput: normalized,
          verifiedWaybill: "",
          error: `Wrong package scanned ("${normalized}"). Expected Waybill ${target.waybill}.`,
        });
      }
    },
    [orders],
  );

  async function handlePhotoBarcodeScan(file: File, target: number | "any" | "pickup") {
    try {
      const { value, unsupported } = await decodeWaybillFromPhoto(file);
      if (value) {
        applyScannedWaybill(value, target);
      } else {
        const msg = unsupported
          ? "Camera barcode auto-decode is unsupported in this browser — enter G-... waybill digits manually below."
          : "Could not read barcode clearly from photo. Hold steady in good light or enter G-... manually.";
        if (target === "any" || target === "pickup") {
          setBannerNotice(target === "pickup" ? `Pickup scan: ${msg}` : msg);
          window.setTimeout(() => setBannerNotice(""), 4000);
        } else {
          patchOrderState(target, { error: msg });
        }
      }
    } catch {
      if (target === "pickup") {
        setBannerNotice("Pickup scan: could not decode the photo — use Live Scan or type the G-... waybill.");
        window.setTimeout(() => setBannerNotice(""), 4000);
      } else if (target !== "any") {
        patchOrderState(target, { error: "Could not decode photo. Please enter G-... waybill manually." });
      }
    }
  }

  useEffect(() => {
    if (liveScanForOrder === null) {
      stopLiveCamera();
      return;
    }

    let cancelled = false;

    void (async () => {
      const Ctor = getDetectorCtor();
      if (!navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) setLiveScanError("Camera video requires HTTPS. Use Photo Scan or manual Waybill entry.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
        if (!Ctor) {
          setLiveScanError("Live BarcodeDetector unsupported on this browser — tap Photo Scan or enter G-... manually.");
          return;
        }
        const detector = await createScannerDetector(Ctor);
        let frameBusy = false;
        scanTimerRef.current = window.setInterval(() => {
          const v = videoRef.current;
          if (cancelled || frameBusy || !v || v.readyState < 2) return;
          frameBusy = true;
          void detector
            .detect(v)
            .then((codes) => {
              if (cancelled) return;
              const hit = codes.find((c) => c.rawValue?.trim())?.rawValue?.trim();
              if (hit) {
                const target = liveScanForOrder;
                if (target === "pickup") {
                  // Rapid warehouse-door mode: stay open and de-duplicate repeated reads of one label.
                  const code = normalizeWaybill(hit);
                  if (code && code !== lastPickupScanRef.current) {
                    lastPickupScanRef.current = code;
                    applyScannedWaybill(hit, "pickup");
                  }
                  return;
                }
                stopLiveCamera();
                setLiveScanForOrder(null);
                applyScannedWaybill(hit, target);
              }
            })
            .catch(() => {})
            .finally(() => {
              frameBusy = false;
            });
        }, 220);
      } catch {
        if (!cancelled) setLiveScanError("Camera permission denied. Use Photo Scan or manual Waybill entry.");
      }
    })();

    return () => {
      cancelled = true;
      stopLiveCamera();
    };
  }, [liveScanForOrder, applyScannedWaybill, stopLiveCamera]);

  function captureGpsForOrder(orderId: number) {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      patchOrderState(orderId, {
        gpsLoading: false,
        gpsError: "Geolocation API is unavailable on this device/browser.",
      });
      return;
    }
    patchOrderState(orderId, { gpsLoading: true, gpsError: "" });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)} (±${Math.round(pos.coords.accuracy)}m)`;
        patchOrderState(orderId, {
          podGps: coords,
          podTimestamp: new Date().toISOString(),
          gpsLoading: false,
          gpsError: "",
        });
      },
      (err) => {
        patchOrderState(orderId, {
          gpsLoading: false,
          gpsError: `GPS permission required (${err.message || "enable Location Services and tap Retry GPS"}).`,
        });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  }

  async function handleCompleteOrder(order: CourierOrderCard) {
    const st = getOrderState(order.id);
    if (st.submitting) return;

    // MANDATORY: this parcel must have been scanned for pickup at the warehouse door first.
    if (!order.driverPickedUpAt) {
      patchOrderState(order.id, {
        error: "Pickup scan required: scan this parcel at the warehouse with “Scan Parcel for Pickup” before confirming delivery.",
      });
      return;
    }

    const mode: "otp" | "leave_at_door" = order.payment === "cod" ? "otp" : st.cardMode;
    patchOrderState(order.id, { submitting: true, error: "" });

    try {
      const res = await completeCourierDelivery({
        orderId: order.id,
        scannedWaybill: st.verifiedWaybill,
        mode,
        otp: st.otp,
        cashCollectedConfirmed: order.payment === "cod" ? st.cashCollected : true,
        podPhoto: mode === "leave_at_door" ? st.podPhoto : undefined,
        podGps: mode === "leave_at_door" ? st.podGps : undefined,
        podTimestamp: mode === "leave_at_door" ? st.podTimestamp || new Date().toISOString() : undefined,
      });

      if (!res.ok) {
        patchOrderState(order.id, { submitting: false, error: res.error || "Could not complete delivery." });
        return;
      }

      setCompletedReceipts((prev) => [
        {
          orderId: order.id,
          waybill: order.waybill,
          customerName: order.customerName,
          payment: order.payment,
          totalFils: order.totalFils,
          whatsappUrl: res.whatsappUrl || "",
        },
        ...prev,
      ]);
      setOrders((prev) => prev.filter((item) => item.id !== order.id));
    } catch {
      patchOrderState(order.id, { submitting: false, error: "Network error — please try again." });
    }
  }

  async function handleLogFailedAttempt(order: CourierOrderCard) {
    const st = getOrderState(order.id);
    if (st.submitting) return;
    patchOrderState(order.id, { submitting: true, error: "" });

    try {
      const res = await reportCourierDeliveryAttempt({
        orderId: order.id,
        scannedWaybill: st.verifiedWaybill || order.waybill,
        reason: st.rescheduleReason,
      });
      if (!res.ok) {
        patchOrderState(order.id, { submitting: false, error: res.error || "Could not log attempt." });
        return;
      }
      setBannerNotice(`✓ Logged reschedule for ${order.waybill} — return package to Glova Warehouse`);
      window.setTimeout(() => setBannerNotice(""), 4500);
      setOrders((prev) => prev.filter((item) => item.id !== order.id));
    } finally {
      patchOrderState(order.id, { submitting: false });
    }
  }

  /* ---------------- PIN Authentication Gate (Zero /admin access) ---------------- */
  if (!authorized) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-[#f8fafc] px-4 py-8 text-slate-900">
        <section className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-1.5">
              <img src="/images/glova-logo.png" alt="Glova" className="h-full w-full object-contain" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-[#0f172a]">Glova Express · Courier Portal</h1>
              <p className="text-xs text-slate-500">Individual Driver Login · UAE Field Delivery &amp; OTP Verification</p>
            </div>
          </div>

          <form onSubmit={(e) => void handlePinSubmit(e)} className="mt-5 space-y-4">
            <label className="block space-y-1.5">
              <span className="block text-xs font-semibold text-slate-700">Your Personal 4-Digit Driver PIN</span>
              <input
                type="password"
                dir="ltr"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                autoFocus
                maxLength={4}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="••••"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-center font-mono text-lg tracking-[0.25em] text-slate-900 outline-none focus:border-[#0f172a] focus:ring-2 focus:ring-slate-900/10"
              />
            </label>

            {pinError && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
                {pinError}
              </p>
            )}

            <button
              type="submit"
              disabled={pinBusy || !pin.trim()}
              className="w-full rounded-xl bg-[#0f172a] py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-50"
            >
              {pinBusy ? "Verifying PIN…" : "Unlock Active Deliveries"}
            </button>
          </form>

          <p className="mt-4 text-center text-[11px] text-slate-400">
            Authorized Glova Delivery Drivers Only · Isolated Session
          </p>
        </section>
      </main>
    );
  }

  /* ---------------- Authenticated Mobile-First Courier Route View ---------------- */
  return (
    <main className="min-h-screen bg-[#f8fafc] pb-16 text-slate-900">
      {/* Sticky Driver Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold text-[#0f172a]">Glova Express · Active Stops</h1>
            <p className="text-[11px] font-medium text-slate-500">
              {orders.length} {orders.length === 1 ? "package" : "packages"} Out for Delivery
            </p>
            <p className="mt-1 inline-flex max-w-full items-center gap-1 truncate rounded-full bg-[#0f172a] px-2 py-0.5 text-[10.5px] font-bold text-white">
              <span className="shrink-0 text-slate-300">Driver:</span>
              <span className="truncate">{driverName || "Glova Courier"}</span>
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#0f172a] px-3 py-1.5 text-xs font-semibold text-white shadow-2xs">
              <span>📷 Scan Waybill</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handlePhotoBarcodeScan(file, "any");
                  e.target.value = "";
                }}
              />
            </label>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void refreshActiveDeliveries()}
              aria-label="Refresh deliveries"
              className="rounded-full border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
            >
              {refreshing ? "…" : "↻"}
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600"
            >
              Lock
            </button>
          </div>
        </div>
      </header>

      {/* ── MANDATORY Pickup Reconciliation Banner (warehouse manifest vs driver scanned count) ── */}
      <section className="mx-auto mt-3 max-w-lg rounded-2xl border-2 border-slate-900/10 bg-white p-3.5 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <p className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600">🏭 Warehouse Pickup Reconciliation</p>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${allPickupsMatched ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>
            {refreshing ? "Syncing…" : allPickupsMatched ? "Manifest matched" : `${pendingPickups} to scan`}
          </span>
        </div>

        <p className="mt-2 text-xs font-semibold leading-relaxed text-slate-700">
          Warehouse Manifest Total: <span className="tabular-nums font-extrabold text-slate-900">{manifestTotal} Parcels</span>
          <span className="mx-1.5 text-slate-300">|</span>
          Your Scanned Count: <span className="tabular-nums font-extrabold text-slate-900">{scannedPickups} / {manifestTotal}</span>
        </p>

        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={manifestTotal} aria-valuenow={scannedPickups}>
          <div
            className={`h-full rounded-full transition-all ${allPickupsMatched ? "bg-emerald-600" : "bg-amber-500"}`}
            style={{ width: manifestTotal ? `${Math.round((scannedPickups / manifestTotal) * 100)}%` : "0%" }}
          />
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={pickupBusy || manifestTotal === 0}
            onClick={() => {
              lastPickupScanRef.current = "";
              setLiveScanError("");
              setLiveScanForOrder("pickup");
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0f172a] px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50"
          >
            📷 Scan Parcel for Pickup
          </button>

          <label className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800">
            🖼️ Photo Scan
            <input
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handlePhotoBarcodeScan(file, "pickup");
                e.target.value = "";
              }}
            />
          </label>

          <div className="flex flex-1 items-center gap-1.5">
            <input
              dir="ltr"
              value={pickupInput}
              onChange={(e) => setPickupInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                if (!pickupInput.trim()) return;
                applyScannedWaybill(pickupInput, "pickup");
                setPickupInput("");
              }}
              placeholder="Or type G-... waybill"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-[11.5px] uppercase outline-none focus:border-slate-900"
            />
            <button
              type="button"
              disabled={pickupBusy || !pickupInput.trim()}
              onClick={() => {
                applyScannedWaybill(pickupInput, "pickup");
                setPickupInput("");
              }}
              className="rounded-lg bg-slate-900 px-2.5 py-2 text-[11px] font-bold text-white disabled:opacity-50"
            >
              Verify
            </button>
          </div>
        </div>

        {allPickupsMatched ? (
          <p className="mt-3 rounded-xl border-2 border-emerald-500 bg-emerald-50 px-3 py-2.5 text-xs font-extrabold text-emerald-900">
            ✓ All {manifestTotal} {manifestTotal === 1 ? "Parcel" : "Parcels"} Matched &amp; Verified — you may deliver &amp; confirm each stop.
          </p>
        ) : (
          <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11.5px] font-semibold text-amber-900">
            {pendingPickups} of {manifestTotal} {pendingPickups === 1 ? "parcel is" : "parcels are"} still unscanned at the warehouse door. A parcel cannot be delivered until its pickup scan is recorded ({scannedPickups} / {manifestTotal}).
          </p>
        )}
      </section>

      <div className="mx-auto max-w-lg space-y-4 px-3.5 pt-4">
        {bannerNotice && (
          <div role="status" className="rounded-xl border border-slate-300 bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm">
            {bannerNotice}
          </div>
        )}

        {/* Recently Completed Deliveries in Current Session (with 1-Tap WhatsApp Confirmation) */}
        {completedReceipts.map((done) => (
          <section
            key={`done-${done.orderId}`}
            className="space-y-2.5 rounded-2xl border border-emerald-300 bg-emerald-50/90 p-4 shadow-2xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="inline-block rounded-full bg-emerald-700 px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
                  ✓ DELIVERED · {done.waybill}
                </span>
                <p className="mt-1 text-sm font-bold text-emerald-950">
                  Order #{done.orderId} · {done.customerName}
                </p>
                {done.payment === "cod" && (
                  <p className="mt-0.5 text-xs font-semibold text-amber-900">
                    Cash Liability Recorded: {formatAed(done.totalFils)} (Hand over to Glova Finance to settle)
                  </p>
                )}
              </div>
            </div>
            {done.whatsappUrl && (
              <a
                href={done.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1d5634] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800"
              >
                <span>WhatsApp Customer Confirmation ↗</span>
              </a>
            )}
          </section>
        ))}

        {/* Empty Route State */}
        {orders.length === 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-2xs">
            <p className="text-sm font-semibold text-slate-800">No packages currently Out for Delivery</p>
            <p className="mt-1 text-xs text-slate-500">
              Packages appear here automatically as soon as Glova Warehouse dispatches them Out for Delivery.
            </p>
          </div>
        )}

        {/* Active Out-for-Delivery Cards */}
        {orders.map((order) => {
          const st = getOrderState(order.id);
          const step1Unlocked = normalizeWaybill(st.verifiedWaybill) === normalizeWaybill(order.waybill);
          const isCod = order.payment === "cod";

          return (
            <article
              key={order.id}
              id={`courier-order-${order.id}`}
              className="space-y-3.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
            >
              {/* Card Header: Waybill G-... + Payment Collection Badge */}
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-xs font-bold tracking-wide text-white">
                      {order.waybill}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">
                      Order #{order.id} · {order.piecesCount} {order.piecesCount === 1 ? "pc" : "pcs"}
                    </span>
                  </div>
                </div>

                {order.driverPickedUpAt ? (
                  <span
                    title={`Scanned at warehouse pickup${order.driverPickedUpBy ? ` by ${order.driverPickedUpBy}` : ""}`}
                    className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[10.5px] font-bold text-emerald-800"
                  >
                    ✓ Verified at Pickup ({scannedPickups} / {manifestTotal})
                  </span>
                ) : (
                  <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[10.5px] font-bold text-amber-900">
                    ⚠ Pickup Scan Pending
                  </span>
                )}
                {isCod ? (
                  <span className="rounded-xl border border-amber-400 bg-amber-100 px-3 py-1 tabular-nums text-xs font-extrabold text-amber-950">
                    COLLECT CASH: {formatAed(order.totalFils)}
                  </span>
                ) : (
                  <span className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-800">
                    PAID BY CARD
                  </span>
                )}
              </div>

              {/* Recipient & Navigation Details */}
              <div className="space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs">
                <p className="text-sm font-bold text-slate-900">{order.customerName}</p>
                <p className="leading-relaxed text-slate-700">{order.address || "Dubai, UAE"}</p>
                <div className="flex flex-wrap items-center gap-2 pt-1.5">
                  {order.phone && (
                    <a
                      href={`tel:${order.phone.replace(/\s+/g, "")}`}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
                    >
                      📞 Call {order.phone}
                    </a>
                  )}
                  <a
                    href={`https://maps.google.com/?q=${encodeURIComponent(order.address || "Dubai, UAE")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
                  >
                    🗺️ Navigate ↗
                  </a>
                </div>
              </div>

              {/* STEP 1 — Mandatory Package Barcode Scan */}
              <div
                className={`rounded-xl border p-3 ${
                  step1Unlocked
                    ? "border-emerald-300 bg-emerald-50/60"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                    Step 1 · Scan Package Waybill ({order.waybill})
                  </span>
                  {step1Unlocked && (
                    <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-bold text-white">
                      ✓ Verified
                    </span>
                  )}
                </div>

                {!step1Unlocked ? (
                  <div className="mt-2.5 space-y-2">
                    <div className="flex gap-2">
                      <label className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#0f172a] px-3 py-2.5 text-xs font-semibold text-white shadow-2xs">
                        <span>📷 Scan Package Barcode</span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          hidden
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void handlePhotoBarcodeScan(file, order.id);
                            e.target.value = "";
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setLiveScanError("");
                          setLiveScanForOrder(order.id);
                        }}
                        title="Open live video scanner"
                        className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700"
                      >
                        🎥 Live
                      </button>
                    </div>

                    <div className="flex gap-1.5">
                      <input
                        value={st.waybillInput}
                        onChange={(e) => patchOrderState(order.id, { waybillInput: e.target.value, error: "" })}
                        placeholder={`Or type ${order.waybill}…`}
                        aria-label={`Enter waybill ${order.waybill}`}
                        className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs uppercase outline-none focus:border-[#0f172a]"
                      />
                      <button
                        type="button"
                        onClick={() => applyScannedWaybill(st.waybillInput, order.id)}
                        className="shrink-0 rounded-xl border border-slate-900 bg-white px-3.5 py-2 text-xs font-bold text-slate-900"
                      >
                        Verify
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-1 font-mono text-xs font-semibold text-emerald-900">
                    Package barcode {st.verifiedWaybill} matched — proceed to Step 2 below.
                  </p>
                )}
              </div>

              {/* STEP 2 — Fraud-Proof Completion Controls (Unlocked ONLY after Step 1) */}
              <div
                className={`space-y-3 rounded-xl border p-3.5 transition ${
                  step1Unlocked
                    ? "border-slate-300 bg-white"
                    : "pointer-events-none border-slate-200 bg-slate-50 opacity-50"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                    Step 2 · Handover &amp; Proof of Delivery
                  </span>
                  {!step1Unlocked && (
                    <span className="text-[10px] font-semibold text-slate-500">Scan G-... first</span>
                  )}
                </div>

                {isCod ? (
                  /* STRICT COD WORKFLOW: Cash-First Checkbox -> Customer 4-Digit OTP (NO Leave at Door) */
                  <div className="space-y-3">
                    <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3">
                      <input
                        type="checkbox"
                        checked={st.cashCollected}
                        disabled={!step1Unlocked || st.submitting}
                        onChange={(e) => patchOrderState(order.id, { cashCollected: e.target.checked, error: "" })}
                        className="mt-0.5 h-5 w-5 shrink-0 accent-amber-900"
                      />
                      <span className="text-xs font-bold leading-snug text-amber-950">
                        Step 1: Cash Collected in Hand ({formatAed(order.totalFils)})
                        <span className="mt-0.5 block text-[11px] font-normal text-amber-900/85">
                          Mandatory before unlocking OTP. Leave-at-door is strictly disabled for COD orders.
                        </span>
                      </span>
                    </label>

                    <div className={st.cashCollected ? "" : "pointer-events-none opacity-45"}>
                      <label className="block space-y-1">
                        <span className="block text-xs font-bold text-slate-800">
                          Step 2: Enter Customer 4-Digit OTP
                        </span>
                        <input
                          type="text"
                          dir="ltr"
                          inputMode="numeric"
                          maxLength={4}
                          disabled={!step1Unlocked || !st.cashCollected || st.submitting}
                          value={st.otp}
                          onChange={(e) =>
                            patchOrderState(order.id, {
                              otp: e.target.value.replace(/\D/g, "").slice(0, 4),
                              error: "",
                            })
                          }
                          placeholder="4-digit code from customer"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-center font-mono text-base font-bold tracking-[0.35em] outline-none focus:border-[#0f172a]"
                        />
                      </label>

                      <button
                        type="button"
                        disabled={!step1Unlocked || !st.cashCollected || st.otp.length !== 4 || st.submitting}
                        onClick={() => void handleCompleteOrder(order)}
                        className="mt-2.5 w-full rounded-xl bg-[#0f172a] py-3 text-xs font-bold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-45"
                      >
                        {st.submitting ? "Verifying OTP & Recording COD…" : `Verify OTP & Complete COD (${formatAed(order.totalFils)})`}
                      </button>
                    </div>
                  </div>
                ) : (
                  /* CARD-PAID WORKFLOW: Customer 4-Digit OTP OR Leave at Door (Mandatory Camera Photo + GPS) */
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
                      <button
                        type="button"
                        onClick={() => patchOrderState(order.id, { cardMode: "otp", error: "" })}
                        className={`rounded-lg py-2 text-xs font-semibold transition ${
                          st.cardMode === "otp" ? "bg-[#0f172a] text-white shadow-2xs" : "text-slate-600"
                        }`}
                      >
                        Customer 4-Digit OTP
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          patchOrderState(order.id, { cardMode: "leave_at_door", error: "" });
                          if (!st.podGps && !st.gpsLoading) {
                            captureGpsForOrder(order.id);
                          }
                        }}
                        className={`rounded-lg py-2 text-xs font-semibold transition ${
                          st.cardMode === "leave_at_door" ? "bg-[#0f172a] text-white shadow-2xs" : "text-slate-600"
                        }`}
                      >
                        Leave at Door / Security
                      </button>
                    </div>

                    {st.cardMode === "otp" ? (
                      <div className="space-y-2.5">
                        <label className="block space-y-1">
                          <span className="block text-xs font-bold text-slate-800">
                            Enter Customer 4-Digit OTP
                          </span>
                          <input
                            type="text"
                            dir="ltr"
                            inputMode="numeric"
                            maxLength={4}
                            disabled={!step1Unlocked || st.submitting}
                            value={st.otp}
                            onChange={(e) =>
                              patchOrderState(order.id, {
                                otp: e.target.value.replace(/\D/g, "").slice(0, 4),
                                error: "",
                              })
                            }
                            placeholder="4-digit code from customer"
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-center font-mono text-base font-bold tracking-[0.35em] outline-none focus:border-[#0f172a]"
                          />
                        </label>
                        <button
                          type="button"
                          disabled={!step1Unlocked || st.otp.length !== 4 || st.submitting}
                          onClick={() => void handleCompleteOrder(order)}
                          className="w-full rounded-xl bg-[#0f172a] py-3 text-xs font-bold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-45"
                        >
                          {st.submitting ? "Verifying OTP…" : "Verify OTP & Mark Delivered"}
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2.5 rounded-xl border border-sky-200 bg-sky-50/50 p-3">
                        <p className="text-[11px] font-medium text-sky-950">
                          Customer not home? Capture a live doorstep/security camera photo + GPS coordinates:
                        </p>

                        {/* Mandatory Live Camera Photo */}
                        <div className="flex items-center gap-3">
                          {st.podPhoto && (
                            <img
                              src={st.podPhoto}
                              alt="Doorstep proof"
                              className="h-14 w-14 shrink-0 rounded-lg border border-sky-300 bg-white object-cover"
                            />
                          )}
                          <label className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-700 bg-white px-3 py-2.5 text-xs font-bold text-sky-900">
                            <span>{st.podPhoto ? "📷 Retake Doorstep Photo" : "📷 Take Live Doorstep Photo *"}</span>
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              hidden
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) {
                                  void compressPodPhotoToDataUrl(file)
                                    .then((dataUrl) => {
                                      patchOrderState(order.id, {
                                        podPhoto: dataUrl,
                                        podTimestamp: new Date().toISOString(),
                                        error: "",
                                      });
                                    })
                                    .catch(() => {
                                      patchOrderState(order.id, { error: "Could not process photo." });
                                    });
                                }
                                e.target.value = "";
                              }}
                            />
                          </label>
                        </div>

                        {/* Mandatory GPS Coordinates & Timestamp */}
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-sky-200 bg-white px-3 py-2 text-[11px]">
                          <div className="min-w-0">
                            {st.podGps ? (
                              <>
                                <span className="block truncate font-mono font-bold text-emerald-800">
                                  📍 {st.podGps}
                                </span>
                                <span className="block text-[10px] text-slate-500">
                                  Timestamp: {(st.podTimestamp || new Date().toISOString()).replace("T", " ").slice(0, 19)}
                                </span>
                              </>
                            ) : (
                              <span className="text-slate-600">
                                {st.gpsLoading ? "Capturing live GPS…" : st.gpsError || "GPS coordinates required *"}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={st.gpsLoading}
                            onClick={() => captureGpsForOrder(order.id)}
                            className="shrink-0 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-800"
                          >
                            {st.podGps ? "Refresh GPS" : "📍 Capture GPS"}
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={!step1Unlocked || !st.podPhoto || !st.podGps || st.submitting}
                          onClick={() => void handleCompleteOrder(order)}
                          className="w-full rounded-xl bg-[#0f172a] py-3 text-xs font-bold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-45"
                        >
                          {st.submitting ? "Uploading POD…" : "Confirm Leave-at-Door Delivery"}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {st.error && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
                  {st.error}
                </div>
              )}

              {/* Customer Unavailable / Reschedule */}
              <div className="border-t border-slate-100 pt-2.5">
                <button
                  type="button"
                  onClick={() => patchOrderState(order.id, { rescheduleOpen: !st.rescheduleOpen })}
                  className="text-xs font-semibold text-slate-600 underline underline-offset-4 hover:text-slate-900"
                >
                  Customer Unavailable / Reschedule
                </button>

                {st.rescheduleOpen && (
                  <div className="mt-2.5 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="flex flex-wrap gap-1.5">
                      {RESCHEDULE_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => patchOrderState(order.id, { rescheduleReason: preset })}
                          className={`rounded-full border px-2.5 py-1 text-[10.5px] font-medium ${
                            st.rescheduleReason === preset
                              ? "border-slate-900 bg-slate-900 text-white"
                              : "border-slate-300 bg-white text-slate-700"
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <input
                      value={st.rescheduleReason}
                      onChange={(e) => patchOrderState(order.id, { rescheduleReason: e.target.value })}
                      placeholder="Reason / driver note…"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs outline-none"
                    />
                    <button
                      type="button"
                      disabled={st.submitting || !st.rescheduleReason.trim()}
                      onClick={() => void handleLogFailedAttempt(order)}
                      className="w-full rounded-xl border border-rose-300 bg-rose-50 py-2.5 text-xs font-bold text-rose-900 transition hover:bg-rose-100 disabled:opacity-50"
                    >
                      Log Failed Attempt &amp; Return to Warehouse
                    </button>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Live Camera Video Scanner Modal */}
      {liveScanForOrder !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={() => {
            stopLiveCamera();
            setLiveScanForOrder(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Scan package barcode"
            className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2.5">
              <h2 className="text-sm font-bold text-slate-900">Point Camera at Package G-... Barcode</h2>
              <button
                type="button"
                onClick={() => {
                  stopLiveCamera();
                  setLiveScanForOrder(null);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 text-lg leading-none"
              >
                ×
              </button>
            </div>
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-slate-900 bg-black">
              <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                <div className="h-24 w-full rounded-xl border-2 border-white/80" />
              </div>
            </div>
            {liveScanError && (
              <p className="mt-2.5 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900">{liveScanError}</p>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
