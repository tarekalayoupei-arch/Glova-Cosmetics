"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { LeadStage, Note } from "@/lib/operations";
import type { FormEvent, MouseEvent } from "react";
import { addLeadNote, deleteEnquiry, setLeadStage } from "./actions";
import ExportCsv from "./ExportCsv";
import { WholesalePrintButton } from "./WholesaleCatalog";
import type { WholesaleItem } from "./WholesaleCatalog";
import { whatsappNumber } from "@/lib/phone";

/** Copies text to the clipboard; falls back to a temporary field where the Clipboard API is missing. */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* Fall through to the older method. */
  }
  try {
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(field);
    return ok;
  } catch {
    return false;
  }
}

/** Copies the e-mail when its button is clicked and shows "Copied email" briefly beside it. */
function useCopiedEmail() {
  const [copied, setCopied] = useState<number | null>(null);
  useEffect(() => {
    if (copied === null) return;
    const timer = window.setTimeout(() => setCopied(null), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return {
    copied,
    copy: (id: number, email: string) => (event: MouseEvent<HTMLAnchorElement>) => {
      // Row clicks must not be triggered, and the address is copied in case Zoho asks for a login first.
      event.stopPropagation();
      setCopied(id);
      void copyText(email);
    },
  };
}

export type LeadView = { id: number; name: string; email: string; phone: string; type: string; subject: string; message: string; company: string; createdAt: string; stage: LeadStage; notes: Note[] };
export type CustomerView = { key: string; email: string; name: string; phone: string; spend: number; orders: number; lastOrder: string; tags: string[] };

const STAGE_TONE: Record<LeadStage, string> = { new: "bg-[#9a5d52] text-white", contacted: "bg-[#dce8ef] text-[#1f4356]", quoted: "bg-[#f3e7c9] text-[#5b4310]", won: "bg-[#dcefe2] text-[#1d5634]", lost: "bg-[#ececec] text-[#5c5c5c]", ignored: "border border-stone-200 bg-stone-100 text-stone-500" };
const TAG_TONE: Record<string, string> = { VIP: "bg-[#2e1520] text-[#f3e4de]", "Repeat Buyer": "bg-[#e9d9d2] text-[#2e1520]", "B2B Wholesale": "bg-[#dce8ef] text-[#1f4356]", New: "bg-[#dcefe2] text-[#1d5634]" };

/** Column widths of the lead table. Fixed widths keep every control inside the table, however long the text is. */
const LEAD_COLUMNS = ["16%", "16%", "25%", "13%", "16%", "14%"];

const panel = "rounded-2xl border border-[#dfc1b5]/60 bg-white shadow-xs";
const input = "rounded-lg border border-[#dfc1b5] bg-white px-3 py-2 text-sm outline-none focus:border-[#9a5d52]";
const action = "whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium";

export default function Crm({ customers, leads, currency, stages, wholesaleItems = [] }: { customers: CustomerView[]; leads: LeadView[]; currency: string; stages: { id: LeadStage; label: string }[]; wholesaleItems?: WholesaleItem[] }) {
  const router = useRouter();
  const [stageOverrides, setStageOverrides] = useState<Record<number, LeadStage>>({});
  const [draftStages, setDraftStages] = useState<Record<number, LeadStage>>({});
  const [updatingIds, setUpdatingIds] = useState<Record<number, boolean>>({});
  const [updatedIds, setUpdatedIds] = useState<Record<number, boolean>>({});
  const [pipelineBanner, setPipelineBanner] = useState<string>("");
  const [customerQuery, setCustomerQuery] = useState("");
  const [leadQuery, setLeadQuery] = useState("");
  const [stage, setStage] = useState("active");
  const [notesFor, setNotesFor] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);
  const { copied, copy: copyEmail } = useCopiedEmail();
  const feedbackTimers = useRef<Record<number, number>>({});
  const bannerTimer = useRef<number | undefined>(undefined);

  const leadRows = useMemo(
    () => leads.map((lead) => (lead.id in stageOverrides ? { ...lead, stage: stageOverrides[lead.id] } : lead)),
    [leads, stageOverrides],
  );

  useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get("q") ?? "";
    if (!initial) return;
    const frame = window.requestAnimationFrame(() => setLeadQuery(initial));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => () => {
    for (const timer of Object.values(feedbackTimers.current)) window.clearTimeout(timer);
    window.clearTimeout(bannerTimer.current);
  }, []);

  const money = (fils: number) => `${currency}${Math.round(fils / 100).toLocaleString("en-US")}`;
  const date = (iso: string) => (iso ? new Date(iso).toLocaleDateString("en-AE", { day: "numeric", month: "short", year: "numeric" }) : "—");
  // The company is already shown in the first column, so it is not repeated in the message.
  const messageOf = (lead: LeadView) => lead.message.replace(/^Company:.*\n+/m, "");

  const activeStages = useMemo(() => stages.filter((item) => item.id !== "ignored"), [stages]);
  const ignoredCount = useMemo(() => leadRows.filter((lead) => lead.stage === "ignored").length, [leadRows]);

  const shownCustomers = useMemo(() => {
    const wanted = customerQuery.trim().toLowerCase();
    return customers.filter((customer) => !wanted || `${customer.name} ${customer.email} ${customer.phone} ${customer.tags.join(" ")}`.toLowerCase().includes(wanted));
  }, [customers, customerQuery]);

  const shownLeads = useMemo(() => {
    const wanted = leadQuery.trim().toLowerCase();
    return leadRows.filter((lead) => {
      const stageMatch = stage === "active"
        ? lead.stage !== "ignored"
        : stage === "all"
          ? true
          : lead.stage === stage;
      return stageMatch && (!wanted || `${lead.name} ${lead.email} ${lead.phone} ${lead.company} ${lead.subject}`.toLowerCase().includes(wanted));
    });
  }, [leadRows, leadQuery, stage]);

  async function handleStageSubmit(event: FormEvent<HTMLFormElement>, lead: LeadView) {
    event.preventDefault();
    if (updatingIds[lead.id]) return;
    const selectedStage = draftStages[lead.id] ?? lead.stage;
    setUpdatingIds((current) => ({ ...current, [lead.id]: true }));
    setUpdatedIds((current) => {
      if (!current[lead.id]) return current;
      const next = { ...current };
      delete next[lead.id];
      return next;
    });

    const fd = new FormData();
    fd.set("id", String(lead.id));
    fd.set("stage", selectedStage);

    try {
      await setLeadStage(fd);
      setStageOverrides((current) => ({ ...current, [lead.id]: selectedStage }));
      setDraftStages((current) => {
        if (!(lead.id in current)) return current;
        const next = { ...current };
        delete next[lead.id];
        return next;
      });
      setUpdatedIds((current) => ({ ...current, [lead.id]: true }));
      if (feedbackTimers.current[lead.id]) window.clearTimeout(feedbackTimers.current[lead.id]);
      feedbackTimers.current[lead.id] = window.setTimeout(() => {
        setUpdatedIds((current) => {
          const next = { ...current };
          delete next[lead.id];
          return next;
        });
        delete feedbackTimers.current[lead.id];
      }, 2500);

      if (selectedStage === "ignored" && stage === "active") {
        setPipelineBanner(`✓ Updated! Enquiry #${lead.id} moved to Archived / Ignored`);
        window.clearTimeout(bannerTimer.current);
        bannerTimer.current = window.setTimeout(() => setPipelineBanner(""), 2500);
      } else if (selectedStage !== "ignored" && stage === "ignored") {
        const label = stages.find((item) => item.id === selectedStage)?.label ?? selectedStage;
        setPipelineBanner(`✓ Updated! Enquiry #${lead.id} restored to ${label}`);
        window.clearTimeout(bannerTimer.current);
        bannerTimer.current = window.setTimeout(() => setPipelineBanner(""), 2500);
      }

      router.refresh();
    } finally {
      setUpdatingIds((current) => {
        const next = { ...current };
        delete next[lead.id];
        return next;
      });
    }
  }

  const customerCsv = [["Name", "Email", "Phone", "Orders", "Total spend (AED)", "Last order", "Segments"],
    ...shownCustomers.map((customer) => [customer.name, customer.email, customer.phone, customer.orders, (customer.spend / 100).toFixed(2), date(customer.lastOrder), customer.tags.join("; ")])];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-4xl italic text-[#9a5d52]">CRM & Leads</h1>
        <p className="mt-1 text-sm text-[#6b5a56]">Every customer is built automatically from their orders and enquiries.</p>
      </div>

      <div className="flex justify-end"><WholesalePrintButton items={wholesaleItems} currency={currency} /></div>

      <section className={panel} aria-labelledby="customers-title">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#f1e4df] p-4">
          <div>
            <h2 id="customers-title" className="font-serif text-2xl italic text-[#9a5d52]">Customer directory</h2>
            <p className="text-xs text-[#6b5a56]">{customers.length} people · VIP = AED 2,000+ spent · Repeat Buyer = 2+ orders</p>
          </div>
          <ExportCsv filename="glova-customers.csv" rows={customerCsv} label="Export CSV" />
        </div>
        <div className="p-3">
          <input value={customerQuery} onChange={(event) => setCustomerQuery(event.target.value)} placeholder="Search name, e-mail, phone or segment…" aria-label="Search customers" className={`${input} w-full`} />
        </div>

        {/* Mobile Customer Cards (< md) */}
        <div className="space-y-2.5 p-3 pt-0 md:hidden">
          {shownCustomers.length === 0 && <p className="py-8 text-center text-sm text-[#6b5a56]">No customers match.</p>}
          {shownCustomers.map((customer) => (
            <article key={customer.key} className="space-y-2 rounded-xl border border-[#dfc1b5]/70 bg-white p-3.5 shadow-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#2e1520]">{customer.name || "—"}</p>
                  <p className="mt-0.5 break-all text-xs text-[#6b5a56]">{customer.email}</p>
                  <p className="text-xs text-[#6b5a56]">{customer.phone || "—"}</p>
                </div>
                <div className="shrink-0 text-end">
                  <strong className="block tabular-nums text-sm font-bold text-[#2e1520]">{money(customer.spend)}</strong>
                  <span className="text-[11px] text-[#6b5a56]">{customer.orders} {customer.orders === 1 ? "order" : "orders"}</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[#f1e4df] pt-2">
                <div className="flex flex-wrap gap-1">
                  {customer.tags.map((tag) => (
                    <span key={tag} className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium ${TAG_TONE[tag] ?? "bg-[#f1e4df]"}`}>{tag}</span>
                  ))}
                </div>
                <span className="text-[11px] text-[#6b5a56]">Last: {date(customer.lastOrder)}</span>
              </div>
            </article>
          ))}
        </div>

        {/* Desktop Customer Table (md: and up) */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[820px] text-left text-[13px]">
            <thead className="bg-[#f7f1ee] text-[11px] uppercase tracking-wider text-[#9a5d52]">
              <tr><th className="px-3 py-2 pl-5 font-semibold">Customer</th><th className="px-3 py-2 font-semibold">Contact</th><th className="px-3 py-2 font-semibold">Orders</th><th className="px-3 py-2 font-semibold">Total spend</th><th className="px-3 py-2 font-semibold">Last order</th><th className="px-3 py-2 pr-5 font-semibold">Segments</th></tr>
            </thead>
            <tbody>
              {shownCustomers.length === 0 && <tr><td colSpan={6} className="px-3 py-10 text-center text-[#6b5a56]">No customers match.</td></tr>}
              {shownCustomers.map((customer) => (
                <tr key={customer.key} className="border-t border-[#f1e4df]">
                  <td className="break-words px-3 py-[var(--cell)] pl-5 font-medium">{customer.name || "—"}</td>
                  <td className="break-all px-3 py-[var(--cell)] text-xs text-[#6b5a56]">{customer.email}<br />{customer.phone || "—"}</td>
                  <td className="px-3 py-[var(--cell)] tabular-nums">{customer.orders}</td>
                  <td className="px-3 py-[var(--cell)] font-semibold tabular-nums">{money(customer.spend)}</td>
                  <td className="px-3 py-[var(--cell)] text-xs">{date(customer.lastOrder)}</td>
                  <td className="px-3 py-[var(--cell)] pr-5"><div className="flex flex-wrap gap-1.5">{customer.tags.map((tag) => <span key={tag} className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${TAG_TONE[tag] ?? "bg-[#f1e4df]"}`}>{tag}</span>)}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={panel} aria-labelledby="pipeline-title">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#f1e4df] p-4">
          <div>
            <h2 id="pipeline-title" className="font-serif text-2xl italic text-[#9a5d52]">B2B wholesale deal pipeline</h2>
            <p className="text-xs text-[#6b5a56]">Move each enquiry from New Lead to Closed Won, Lost or Ignored. Ignored leads auto-archive out of active follow-ups.</p>
          </div>
          {pipelineBanner && (
            <span role="status" className="rounded-full border border-[#a9d5b7] bg-[#e9f6ee] px-3 py-1 text-xs font-semibold text-[#1d5634]">
              {pipelineBanner}
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 gap-2 p-3 md:flex md:flex-wrap md:items-center">
          <input value={leadQuery} onChange={(event) => setLeadQuery(event.target.value)} placeholder="Search company, name, e-mail or phone…" aria-label="Search leads" className={`${input} w-full md:min-w-52 md:flex-1`} />
          <select value={stage} onChange={(event) => setStage(event.target.value)} aria-label="Filter by stage" className={`${input} w-full md:w-auto`}>
            <option value="active">All Active Stages</option>
            {activeStages.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            <option value="ignored">Archived / Ignored ({ignoredCount})</option>
          </select>
        </div>

        {/* Mobile B2B Pipeline Cards (< md) */}
        <div className="space-y-3 p-3 pt-0 md:hidden">
          {shownLeads.length === 0 && (
            <p className="py-8 text-center text-sm text-[#6b5a56]">
              {stage === "ignored" ? "No archived / ignored enquiries." : "No active enquiries match."}
            </p>
          )}
          {shownLeads.map((lead) => {
            const digits = whatsappNumber(lead.phone);
            const open = expanded === lead.id;
            const isUpdating = Boolean(updatingIds[lead.id]);
            const isUpdated = Boolean(updatedIds[lead.id]);
            const selectedStage = draftStages[lead.id] ?? lead.stage;
            const waText = `Hello ${lead.name}, this is Glova Cosmetics. Thank you for your enquiry "${lead.subject}". We will get back to you shortly.\nمرحباً ${lead.name}، معك Glova Cosmetics. شكراً لاستفسارك بخصوص "${lead.subject}". سنتواصل معك قريباً.`;
            return (
              <article key={lead.id} className="space-y-2.5 rounded-xl border border-[#dfc1b5]/70 bg-white p-3.5 shadow-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#2e1520]">#{lead.id} · {lead.company || lead.name}</p>
                    <p className="mt-0.5 text-xs text-[#6b5a56]">
                      {date(lead.createdAt)} · {lead.type === "wholesale" ? "Wholesale Buyer" : lead.type === "brand_supply" ? "Brand Supply" : lead.type === "product" ? "Product enquiry" : "Customer"}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${STAGE_TONE[lead.stage]}`}>
                    {stages.find((item) => item.id === lead.stage)?.label ?? lead.stage}
                  </span>
                </div>

                <div className="rounded-lg bg-[#fdfaf8] p-2.5 text-xs">
                  <p className="font-medium text-[#2e1520]">{lead.name}</p>
                  <p className="break-all text-[#6b5a56]">{lead.email} {lead.phone ? `· ${lead.phone}` : ""}</p>
                </div>

                <div>
                  <p className="text-xs font-semibold text-[#2e1520]">{lead.subject}</p>
                  <p className={`mt-0.5 whitespace-pre-line break-words text-xs leading-5 text-[#6b5a56] ${open ? "" : "line-clamp-3"}`}>
                    {messageOf(lead)}
                  </p>
                  {lead.message.length > 90 && (
                    <button type="button" onClick={() => setExpanded(open ? null : lead.id)} className="mt-1 text-xs font-medium text-[#9a5d52] underline">
                      {open ? "Show less" : "Read full message"}
                    </button>
                  )}
                </div>

                <form onSubmit={(event) => void handleStageSubmit(event, lead)} className="flex flex-wrap items-center gap-2 border-t border-[#f1e4df] pt-2.5">
                  <select
                    name="stage"
                    value={selectedStage}
                    onChange={(event) => setDraftStages((current) => ({ ...current, [lead.id]: event.target.value as LeadStage }))}
                    aria-label={`Stage of enquiry ${lead.id}`}
                    className={`${input} min-w-0 flex-1 py-1.5 text-xs`}
                  >
                    {stages.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                  </select>
                  <button
                    type="submit"
                    disabled={isUpdating}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#2e1520] px-3.5 py-2 text-xs font-medium text-white disabled:opacity-60"
                  >
                    {isUpdating && <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-white/35 border-t-white" aria-hidden="true" />}
                    {isUpdating ? "Updating..." : "Update"}
                  </button>
                  {isUpdated && (
                    <span role="status" className="rounded-full border border-[#a9d5b7] bg-[#e9f6ee] px-2.5 py-0.5 text-[11px] font-semibold text-[#1d5634]">
                      ✓ Updated!
                    </span>
                  )}
                </form>

                <div>
                  <button type="button" onClick={() => setNotesFor(notesFor === lead.id ? null : lead.id)} className="text-xs text-[#9a5d52] underline">
                    Notes ({lead.notes.length})
                  </button>
                  {notesFor === lead.id && (
                    <div className="mt-2 space-y-2">
                      {lead.notes.map((note, index) => (
                        <p key={index} className="break-words rounded-lg bg-[#f7f1ee] p-2 text-xs leading-5">
                          <span className="block text-[11px] text-[#9a5d52]">{date(note.at)}</span>
                          {note.text}
                        </p>
                      ))}
                      <form action={addLeadNote} className="flex gap-2">
                        <input type="hidden" name="id" value={lead.id} />
                        <input name="text" required maxLength={500} placeholder="Add note…" className={`${input} min-w-0 flex-1 py-1.5 text-xs`} />
                        <button className="shrink-0 rounded-full bg-[#2e1520] px-3 py-1.5 text-xs text-white">Add</button>
                      </form>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-[#f1e4df] pt-2">
                  {digits ? (
                    <a href={`https://wa.me/${digits}?text=${encodeURIComponent(waText)}`} target="_blank" rel="noopener noreferrer" className={`${action} border border-[#2f6b4a] text-[#2f6b4a]`}>WhatsApp</a>
                  ) : (
                    <span className={`${action} border border-[#dfc1b5] text-[#9a8a85]`}>WhatsApp</span>
                  )}
                  {lead.email.trim() ? (
                    <a href={`https://mail.zoho.com/zm/#mail/compose?to=${encodeURIComponent(lead.email.trim())}&subject=${encodeURIComponent(`Re: ${lead.subject}`)}`} target="_blank" rel="noopener noreferrer" onClick={copyEmail(lead.id, lead.email.trim())} className={`${action} border border-[#9a5d52] text-[#9a5d52]`}>Email</a>
                  ) : (
                    <span className={`${action} border border-[#dfc1b5] text-[#9a8a85]`}>Email</span>
                  )}
                  {copied === lead.id && <span role="status" className="rounded-full bg-[#2e1520] px-2 py-0.5 text-[10px] font-medium text-white">Copied email</span>}
                  <form action={deleteEnquiry} className="ms-auto">
                    <input type="hidden" name="id" value={lead.id} />
                    <button className={`${action} px-2 text-[#b2453a] underline`}>Delete</button>
                  </form>
                </div>
              </article>
            );
          })}
        </div>

        {/* Desktop Pipeline Table (md: and up) */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[1240px] table-fixed text-left text-[13px]">
            <colgroup>
              {LEAD_COLUMNS.map((width, index) => <col key={index} style={{ width }} />)}
            </colgroup>
            <thead className="bg-[#f7f1ee] text-[11px] uppercase tracking-wider text-[#9a5d52]">
              <tr>
                <th className="px-3 py-2 pl-5 font-semibold">Enquiry</th>
                <th className="px-3 py-2 font-semibold">Contact</th>
                <th className="px-3 py-2 font-semibold">Request</th>
                <th className="px-3 py-2 font-semibold">Stage</th>
                <th className="px-3 py-2 font-semibold">Notes</th>
                <th className="px-3 py-2 pr-5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {shownLeads.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-10 text-center text-[#6b5a56]">
                    {stage === "ignored" ? "No archived / ignored enquiries." : "No active enquiries match."}
                  </td>
                </tr>
              )}
              {shownLeads.map((lead) => {
                const digits = whatsappNumber(lead.phone);
                const open = expanded === lead.id;
                const isUpdating = Boolean(updatingIds[lead.id]);
                const isUpdated = Boolean(updatedIds[lead.id]);
                const selectedStage = draftStages[lead.id] ?? lead.stage;
                const waText = `Hello ${lead.name}, this is Glova Cosmetics. Thank you for your enquiry "${lead.subject}". We will get back to you shortly.\nمرحباً ${lead.name}، معك Glova Cosmetics. شكراً لاستفسارك بخصوص "${lead.subject}". سنتواصل معك قريباً.`;
                return (
                  <tr key={lead.id} className="border-t border-[#f1e4df] align-top">
                    <td className="break-words px-3 py-[var(--cell)] pl-5">
                      <p className="font-semibold">#{lead.id} · {lead.company || lead.name}</p>
                      <p className="text-xs text-[#6b5a56]">{date(lead.createdAt)} · <span className={lead.type === "wholesale" ? "text-[#1f4356]" : undefined}>{lead.type === "wholesale" ? "Wholesale Buyer" : lead.type === "brand_supply" ? "Brand Supply" : lead.type === "product" ? "Product enquiry" : "Customer"}</span></p>
                    </td>
                    <td className="break-all px-3 py-[var(--cell)] text-xs"><p className="break-words font-medium">{lead.name}</p><p className="text-[#6b5a56]">{lead.email}</p><p className="text-[#6b5a56]">{lead.phone || "—"}</p></td>
                    <td className="px-3 py-[var(--cell)]">
                      <p className="break-words font-medium">{lead.subject}</p>
                      {/* The full message slides open below the preview; the preview itself is three lines at most. */}
                      <div className={`grid transition-[grid-template-rows] duration-300 ease-out ${open ? "[grid-template-rows:1fr]" : "[grid-template-rows:0fr]"}`}>
                        <p className="min-h-0 overflow-hidden whitespace-pre-line break-words text-xs leading-5 text-[#6b5a56]">{messageOf(lead)}</p>
                      </div>
                      {!open && <p className="mt-0.5 line-clamp-3 whitespace-pre-line break-words text-xs leading-5 text-[#6b5a56]">{messageOf(lead)}</p>}
                      {lead.message.length > 90 && (
                        <button type="button" onClick={() => setExpanded(open ? null : lead.id)} aria-expanded={open} className="mt-1.5 text-xs font-medium text-[#9a5d52] underline underline-offset-4 hover:text-[#2e1520]">
                          {open ? "Show less" : "Read full message"}
                        </button>
                      )}
                    </td>
                    <td className="px-3 py-[var(--cell)]">
                      <form onSubmit={(event) => void handleStageSubmit(event, lead)} className="flex flex-col items-start gap-2">
                        <input type="hidden" name="id" value={lead.id} />
                        <span className={`max-w-full rounded-full px-2.5 py-1 text-xs font-medium ${STAGE_TONE[lead.stage]}`}>{stages.find((item) => item.id === lead.stage)?.label ?? lead.stage}</span>
                        <select
                          name="stage"
                          value={selectedStage}
                          onChange={(event) => setDraftStages((current) => ({ ...current, [lead.id]: event.target.value as LeadStage }))}
                          aria-label={`Stage of enquiry ${lead.id}`}
                          className={`${input} w-full max-w-[150px] py-1.5`}
                        >
                          {stages.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                        </select>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="submit"
                            disabled={isUpdating}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#2e1520] px-3 py-1.5 text-xs text-white transition hover:opacity-90 disabled:opacity-60"
                          >
                            {isUpdating && <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-white/35 border-t-white" aria-hidden="true" />}
                            {isUpdating ? "Updating..." : "Update"}
                          </button>
                          {isUpdated && (
                            <span role="status" className="rounded-full border border-[#a9d5b7] bg-[#e9f6ee] px-2.5 py-0.5 text-[11px] font-semibold text-[#1d5634]">
                              ✓ Updated!
                            </span>
                          )}
                        </div>
                      </form>
                    </td>
                    <td className="px-3 py-[var(--cell)]">
                      <button type="button" onClick={() => setNotesFor(notesFor === lead.id ? null : lead.id)} aria-expanded={notesFor === lead.id} className="text-xs text-[#9a5d52] underline underline-offset-4">Notes ({lead.notes.length})</button>
                      {notesFor === lead.id && (
                        <div className="mt-2 w-full max-w-[230px] space-y-2">
                          {lead.notes.map((note, index) => <p key={index} className="break-words rounded-lg bg-[#f7f1ee] p-2 text-xs leading-5"><span className="block text-[11px] text-[#9a5d52]">{date(note.at)}</span>{note.text}</p>)}
                          <form action={addLeadNote} className="flex gap-2">
                            <input type="hidden" name="id" value={lead.id} />
                            <input name="text" required maxLength={500} placeholder="e.g. quote sent, follow up Tuesday" aria-label={`New note for enquiry ${lead.id}`} className={`${input} min-w-0 flex-1 py-1.5`} />
                            <button className="shrink-0 rounded-full bg-[#2e1520] px-3 py-1.5 text-xs text-white">Add</button>
                          </form>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-[var(--cell)] pr-5">
                      <div className="flex flex-wrap justify-end gap-2">
                        {digits ? <a href={`https://wa.me/${digits}?text=${encodeURIComponent(waText)}`} target="_blank" rel="noopener noreferrer" onClick={(event) => event.stopPropagation()} title="Message this person on WhatsApp" className={`${action} border border-[#2f6b4a] text-[#2f6b4a] transition hover:bg-[#2f6b4a] hover:text-white`}>WhatsApp</a> : <span title="No phone number was provided with this enquiry" className={`${action} border border-[#dfc1b5] text-[#9a8a85]`}>WhatsApp</span>}
                        {lead.email.trim() ? (
                          <a href={`https://mail.zoho.com/zm/#mail/compose?to=${encodeURIComponent(lead.email.trim())}&subject=${encodeURIComponent(`Re: ${lead.subject}`)}`} target="_blank" rel="noopener noreferrer" onClick={copyEmail(lead.id, lead.email.trim())} title="Compose in Zoho Mail — the e-mail address is copied as well" className={`${action} border border-[#9a5d52] text-[#9a5d52] transition hover:bg-[#9a5d52] hover:text-white`}>Email</a>
                        ) : (
                          <span title="No e-mail address was provided with this enquiry" className={`${action} border border-[#dfc1b5] text-[#9a8a85]`}>Email</span>
                        )}
                        {copied === lead.id && <span role="status" className="rounded-full bg-[#2e1520] px-2 py-0.5 text-[10px] font-medium text-white">Copied email</span>}
                        <form action={deleteEnquiry}><input type="hidden" name="id" value={lead.id} /><button className={`${action} px-2 text-[#b2453a] underline underline-offset-4`}>Delete</button></form>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
