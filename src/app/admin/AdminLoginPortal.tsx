"use client";

import { useState } from "react";
import Link from "next/link";
import { useFormStatus } from "react-dom";
import type { AdminRole } from "@/lib/team";
import { login, staffLogin } from "./actions";

export type LoginStaffMember = {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
};

type LoginTab = "admin" | "staff";

const ROLE_LABEL: Record<AdminRole, string> = {
  super: "Super Admin",
  warehouse: "Warehouse",
  b2b: "B2B Sales",
};

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2e1520] px-5 py-3 text-sm font-medium tracking-wide text-white shadow-xs transition hover:bg-[#3d1d2b] focus:outline-none focus:ring-2 focus:ring-[#9a5d52]/40 disabled:cursor-not-allowed disabled:opacity-70"
    >
      {pending ? (
        <>
          <span
            aria-hidden="true"
            className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
          />
          <span>Signing in...</span>
        </>
      ) : (
        <span>{label}</span>
      )}
    </button>
  );
}

function EyeIcon({ open }: { open: boolean }) {
  if (open) {
    return (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
        <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
        <line x1="1" y1="1" x2="23" y2="23" />
      </svg>
    );
  }
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export default function AdminLoginPortal({
  configured,
  staff = [],
  initialTab = "admin",
  error = "",
}: {
  configured: boolean;
  staff?: LoginStaffMember[];
  initialTab?: LoginTab;
  error?: string;
}) {
  const [activeTab, setActiveTab] = useState<LoginTab>(initialTab);
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [showStaffPin, setShowStaffPin] = useState(false);
  const [selectedStaffEmail, setSelectedStaffEmail] = useState<string>(staff[0]?.email ?? "");
  const [tabSwitched, setTabSwitched] = useState(false);

  const visibleError = tabSwitched ? "" : error;

  function switchTab(next: LoginTab) {
    if (next === activeTab) return;
    setActiveTab(next);
    setTabSwitched(true);
  }

  const inputBase =
    "w-full rounded-xl border border-[#dfc1b5] bg-[#fdfaf8] px-3.5 py-2.5 text-sm text-[#2e1520] placeholder:text-[#9a8a85] outline-none transition focus:border-[#9a5d52] focus:bg-white focus:ring-2 focus:ring-[#9a5d52]/15";

  return (
    <main className="grid min-h-screen bg-[#faf6f4] text-[#2e1520] lg:grid-cols-12">
      {/* Left Brand & Operations Panel — Deep Espresso (#2e1520) with Architectural Bronze Accents */}
      <section
        aria-label="Glova Enterprise Operations"
        className="relative flex flex-col justify-between overflow-hidden border-b border-[#9a5d52]/30 bg-[#2e1520] px-6 py-6 text-[#faf6f4] sm:px-10 sm:py-8 lg:col-span-6 lg:border-b-0 lg:border-r lg:p-12 xl:p-16"
      >
        {/* Subtle Architectural Bronze Grid & Radial Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              "radial-gradient(circle at 18% 20%, rgba(154, 93, 82, 0.45), transparent 55%), radial-gradient(circle at 85% 82%, rgba(223, 193, 181, 0.18), transparent 50%)",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-8 hidden w-px bg-gradient-to-b from-transparent via-[#9a5d52]/35 to-transparent lg:block"
        />

        {/* Top Brand Mark & Corporate Entity */}
        <div className="relative z-10 flex items-center justify-between gap-4 lg:block">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#9a5d52]/50 bg-[#faf6f4] p-1.5 shadow-sm lg:h-13 lg:w-13">
              <img
                src="/images/glova-logo.png"
                alt="Glova"
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <span className="block font-serif text-2xl italic leading-none tracking-wide text-[#faf6f4] lg:text-3xl">
                Glova
              </span>
              <span className="mt-1 block text-[10px] font-semibold uppercase tracking-[0.22em] text-[#dfc1b5]">
                GLOVA SWISS GENERAL TRADING L.L.C
              </span>
            </div>
          </div>

          <Link
            href="/"
            className="inline-flex items-center gap-1 rounded-full border border-[#9a5d52]/50 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-[#f3e4de] transition hover:border-[#dfc1b5] hover:bg-white/10 lg:hidden"
          >
            ← Storefront
          </Link>
        </div>

        {/* Center Executive Tagline & Architectural Pillars */}
        <div className="relative z-10 mt-5 lg:my-auto lg:py-10">
          <p className="hidden text-[11px] font-semibold uppercase tracking-[0.24em] text-[#c88d80] lg:block">
            Enterprise ERP · WMS · B2B Portal
          </p>
          <h1 className="mt-0 max-w-xl font-serif text-2xl italic leading-snug text-[#faf6f4] sm:text-3xl lg:mt-3 lg:text-[40px] lg:leading-[1.18]">
            UAE Brand Distribution, B2B Wholesale &amp; Warehouse Operations
          </h1>
          <p className="mt-2 hidden max-w-md text-sm leading-relaxed text-[#dfc1b5]/85 sm:block lg:mt-4">
            Unified control center for real-time FEFO batch inventory, barcode fulfillment, wholesale partner pipelines, and storefront merchandising.
          </p>

          <div className="mt-8 hidden max-w-lg grid-cols-3 gap-3 border-t border-[#9a5d52]/30 pt-6 lg:grid">
            <div className="rounded-xl border border-[#9a5d52]/25 bg-white/[0.03] px-3.5 py-3">
              <span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-[#c88d80]">
                WMS &amp; Barcodes
              </span>
              <span className="mt-1 block text-xs font-medium text-[#faf6f4]">
                FEFO Batch &amp; Scan Sync
              </span>
            </div>
            <div className="rounded-xl border border-[#9a5d52]/25 bg-white/[0.03] px-3.5 py-3">
              <span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-[#c88d80]">
                B2B Wholesale
              </span>
              <span className="mt-1 block text-xs font-medium text-[#faf6f4]">
                Partner CRM &amp; MOQ
              </span>
            </div>
            <div className="rounded-xl border border-[#9a5d52]/25 bg-white/[0.03] px-3.5 py-3">
              <span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-[#c88d80]">
                Pick &amp; Pack
              </span>
              <span className="mt-1 block text-xs font-medium text-[#faf6f4]">
                Verified Dispatch &amp; VAT
              </span>
            </div>
          </div>
        </div>

        {/* Bottom Status Bar */}
        <div className="relative z-10 mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#9a5d52]/30 pt-3.5 text-[11px] text-[#dfc1b5]/90 lg:mt-0 lg:pt-5 lg:text-xs">
          <span className="inline-flex items-center gap-2 font-medium text-[#faf6f4]">
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" aria-hidden="true" />
            <span>● System Operational · Dubai, UAE</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#dfc1b5]/80">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="4" y="11" width="16" height="10" rx="2" />
              <path d="M8 11V7a4 4 0 0 1 8 0v4" />
            </svg>
            <span>Encrypted Enterprise Session</span>
          </span>
        </div>
      </section>

      {/* Right Clean Authentication Panel (#faf6f4 Warm Ivory) */}
      <section className="flex flex-col justify-between bg-[#faf6f4] px-5 py-7 sm:px-10 sm:py-10 lg:col-span-6 lg:p-12 xl:p-16">
        {/* Top Storefront Return Link */}
        <div className="hidden items-center justify-between lg:flex">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9a5d52] transition hover:text-[#2e1520]"
          >
            <span>← Back to Glova Storefront</span>
          </Link>
          <span className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#9a8a85]">
            Authorized Personnel Only
          </span>
        </div>

        {/* Centered Elevated White Login Card */}
        <div className="mx-auto my-auto w-full max-w-md">
          <div className="mb-4 lg:hidden">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9a5d52] transition hover:text-[#2e1520]"
            >
              ← Back to Glova Storefront
            </Link>
          </div>

          <div className="w-full rounded-2xl border border-[#e8d8d2] bg-white p-6 shadow-sm sm:p-8">
            {/* Segmented Mode Tabs */}
            <div
              role="tablist"
              aria-label="Sign-in method"
              className="grid grid-cols-2 gap-1 rounded-xl border border-[#ead7cf] bg-[#faf6f4] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "admin"}
                onClick={() => switchTab("admin")}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  activeTab === "admin"
                    ? "bg-[#2e1520] text-white shadow-xs"
                    : "text-[#6b5a56] hover:text-[#2e1520]"
                }`}
              >
                Admin Login
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "staff"}
                onClick={() => switchTab("staff")}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  activeTab === "staff"
                    ? "bg-[#2e1520] text-white shadow-xs"
                    : "text-[#6b5a56] hover:text-[#2e1520]"
                }`}
              >
                Team / Staff PIN
              </button>
            </div>

            {/* Card Header */}
            <div className="mt-6">
              <h2 className="font-serif text-3xl italic text-[#2e1520]">
                {activeTab === "admin" ? "Executive Admin Sign In" : "Team & Staff Quick Access"}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#6b5a56]">
                {activeTab === "admin"
                  ? "Enter your master administrator password to access full catalog, finance, and WMS controls."
                  : "Fast sign-in for Warehouse / Fulfillment and B2B Sales staff on mobile scanners, tablets, or desktops."}
              </p>
            </div>

            {/* Styled Error Banner */}
            {visibleError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#e6a39a] bg-[#fdecea] px-3.5 py-2.5 text-xs font-medium text-[#8a2f25]"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mt-0.5 shrink-0">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
                <span>{visibleError}</span>
              </div>
            )}

            {!configured ? (
              <div className="mt-6 rounded-xl border border-[#e8c987] bg-[#fbf3dd] p-4 text-xs leading-relaxed text-[#5b4310]">
                Admin sign-in is not configured on this deployment. Set a 16+ character{" "}
                <code className="font-mono font-semibold">ADMIN_PASSWORD</code> environment variable to enable portal access.
              </div>
            ) : activeTab === "admin" ? (
              /* Tab 1: Master Admin Password Login */
              <form action={login} className="mt-6 space-y-4">
                <label className="block space-y-1.5">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#9a5d52]">
                    Administrator Password
                  </span>
                  <div className="relative">
                    <input
                      name="password"
                      type={showAdminPassword ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      maxLength={1024}
                      placeholder="Enter master password…"
                      className={`${inputBase} pr-11`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPassword((prev) => !prev)}
                      aria-label={showAdminPassword ? "Hide password" : "Show password"}
                      title={showAdminPassword ? "Hide password" : "Show password"}
                      className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-[#6b5a56] transition hover:text-[#2e1520]"
                    >
                      <EyeIcon open={showAdminPassword} />
                    </button>
                  </div>
                </label>

                <SubmitButton label="Sign In to Glova Control" />
              </form>
            ) : (
              /* Tab 2: Team / Staff PIN & Passcode Access */
              <form action={staffLogin} className="mt-5 space-y-4">
                {staff.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#9a5d52]">
                      Quick Select Staff Member
                    </span>
                    <div className="grid max-h-36 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                      {staff.map((member) => {
                        const selected = selectedStaffEmail.toLowerCase() === member.email.toLowerCase();
                        return (
                          <button
                            key={member.id}
                            type="button"
                            onClick={() => setSelectedStaffEmail(member.email)}
                            className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition ${
                              selected
                                ? "border-[#9a5d52] bg-[#fdf0eb] ring-1 ring-[#9a5d52]/30"
                                : "border-[#ead7cf] bg-[#fdfaf8] hover:border-[#dfc1b5] hover:bg-white"
                            }`}
                          >
                            <span className="w-full truncate text-xs font-semibold text-[#2e1520]">
                              {member.name}
                            </span>
                            <span className="mt-0.5 text-[10px] font-medium text-[#9a5d52]">
                              {ROLE_LABEL[member.role]}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <label className="block space-y-1.5">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#9a5d52]">
                    Staff Email / ID
                  </span>
                  <input
                    name="username"
                    type="email"
                    required
                    autoComplete="username"
                    value={selectedStaffEmail}
                    onChange={(event) => setSelectedStaffEmail(event.target.value)}
                    placeholder="warehouse@glova.ae"
                    className={inputBase}
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#9a5d52]">
                    Staff PIN / Passcode
                  </span>
                  <div className="relative">
                    <input
                      name="password"
                      type={showStaffPin ? "text" : "password"}
                      required
                      autoComplete="current-password"
                      placeholder="Enter staff PIN or passcode…"
                      className={`${inputBase} pr-11 font-mono tracking-wider`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowStaffPin((prev) => !prev)}
                      aria-label={showStaffPin ? "Hide PIN / passcode" : "Show PIN / passcode"}
                      title={showStaffPin ? "Hide PIN / passcode" : "Show PIN / passcode"}
                      className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-[#6b5a56] transition hover:text-[#2e1520]"
                    >
                      <EyeIcon open={showStaffPin} />
                    </button>
                  </div>
                </label>

                <SubmitButton label="Sign In with Staff Access" />
              </form>
            )}
          </div>
        </div>

        {/* Subtle Right Footer */}
        <p className="mt-6 text-center text-[11px] text-[#9a8a85] lg:mt-0">
          Glova Cosmetics · Business Bay, Dubai, United Arab Emirates
        </p>
      </section>
    </main>
  );
}
