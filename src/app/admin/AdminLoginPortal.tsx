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
  guest: "Guest",
};

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0f172a] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/20 disabled:cursor-not-allowed disabled:opacity-65"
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
    "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-[#0f172a] focus:ring-2 focus:ring-slate-900/10";

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#f8fafc] px-4 py-8 text-slate-900">
      <div className="w-full max-w-md">
        {/* Top Back Link */}
        <div className="mb-3.5 flex items-center justify-between px-0.5">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 transition hover:text-[#0f172a]"
          >
            <span>← Back to Storefront</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            <span>Encrypted Session</span>
          </span>
        </div>

        {/* Crisp Centered Light ERP Card */}
        <section
          aria-label="Glova Operations & Warehouse Sign In"
          className="w-full rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-8"
        >
          {/* Compact Brand Header */}
          <div className="flex items-center gap-3.5 border-b border-slate-100 pb-5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-1.5">
              <img
                src="/images/glova-logo.png"
                alt="Glova"
                className="h-full w-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold tracking-tight text-[#0f172a]">
                Glova Swiss General Trading L.L.C
              </h1>
              <p className="mt-0.5 text-xs font-medium text-slate-500">
                Operations &amp; Warehouse Portal · Dubai
              </p>
            </div>
          </div>

          {/* Segmented Tabs */}
          <div
            role="tablist"
            aria-label="Sign-in method"
            className="mt-5 grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "admin"}
              onClick={() => switchTab("admin")}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                activeTab === "admin"
                  ? "bg-[#0f172a] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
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
                  ? "bg-[#0f172a] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Team / Staff PIN
            </button>
          </div>

          {/* Error Alert Banner */}
          {visibleError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mt-0.5 shrink-0 text-red-600">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <span>{visibleError}</span>
            </div>
          )}

          {!configured ? (
            <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900">
              Admin sign-in is not configured on this deployment. Set a 16+ character{" "}
              <code className="font-mono font-semibold">ADMIN_PASSWORD</code> environment variable to enable portal access.
            </div>
          ) : activeTab === "admin" ? (
            /* Tab 1: Admin Password Login */
            <form action={login} className="mt-5 space-y-4">
              <label className="block space-y-1.5">
                <span className="block text-xs font-semibold text-slate-700">
                  Administrator Password
                </span>
                <div className="relative">
                  <input
                    name="password"
                    type={showAdminPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    maxLength={1024}
                    placeholder="Enter administrator password"
                    className={`${inputBase} pr-11`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPassword((prev) => !prev)}
                    aria-label={showAdminPassword ? "Hide password" : "Show password"}
                    title={showAdminPassword ? "Hide password" : "Show password"}
                    className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-500 transition hover:text-slate-900"
                  >
                    <EyeIcon open={showAdminPassword} />
                  </button>
                </div>
              </label>

              <SubmitButton label="Sign In" />
            </form>
          ) : (
            /* Tab 2: Team / Staff PIN Login */
            <form action={staffLogin} className="mt-5 space-y-4">
              {staff.length > 0 && (
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-slate-700">
                    Select Staff Account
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
                              ? "border-[#0f172a] bg-slate-900/5 ring-1 ring-[#0f172a]/20"
                              : "border-slate-200 bg-slate-50/70 hover:border-slate-300 hover:bg-white"
                          }`}
                        >
                          <span className="w-full truncate text-xs font-semibold text-slate-900">
                            {member.name}
                          </span>
                          <span className="mt-0.5 text-[10px] font-medium text-slate-500">
                            {ROLE_LABEL[member.role]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <label className="block space-y-1.5">
                <span className="block text-xs font-semibold text-slate-700">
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
                <span className="block text-xs font-semibold text-slate-700">
                  Staff PIN / Passcode
                </span>
                <div className="relative">
                  <input
                    name="password"
                    type={showStaffPin ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    placeholder="Enter PIN or passcode"
                    className={`${inputBase} pr-11 font-mono tracking-wider`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowStaffPin((prev) => !prev)}
                    aria-label={showStaffPin ? "Hide PIN / passcode" : "Show PIN / passcode"}
                    title={showStaffPin ? "Hide PIN / passcode" : "Show PIN / passcode"}
                    className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-500 transition hover:text-slate-900"
                  >
                    <EyeIcon open={showStaffPin} />
                  </button>
                </div>
              </label>

              <SubmitButton label="Sign In with Staff PIN" />
            </form>
          )}
        </section>

        <p className="mt-4 text-center text-[11px] text-slate-400">
          Glova Cosmetics · Business Bay, Dubai, UAE
        </p>
      </div>
    </main>
  );
}
