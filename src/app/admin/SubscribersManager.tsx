"use client";

import { useMemo, useState } from "react";
import type { SubscriberMeta } from "@/lib/operations";
import { deleteSubscriber, setSubscriberMeta } from "./actions";
import ExportCsv from "./ExportCsv";

export type SubscriberView = { id: number; email: string; joined: string };

const TONE: Record<SubscriberMeta["status"], string> = { active: "bg-[#dcefe2] text-[#1d5634]", paused: "bg-[#f3e7c9] text-[#5b4310]", unsubscribed: "bg-[#ececec] text-[#5c5c5c]" };
const input = "rounded-lg border border-[#dfc1b5] bg-white px-3 py-1.5 text-[13px] outline-none focus:border-[#9a5d52]";

/** Newsletter subscribers with their status, tags and notes. */
export default function SubscribersManager({ subscribers, meta, statuses }: { subscribers: SubscriberView[]; meta: Record<string, SubscriberMeta>; statuses: { id: SubscriberMeta["status"]; label: string }[] }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [editing, setEditing] = useState<number | null>(null);
  const statusOf = (id: number) => meta[id]?.status ?? "active";

  const shown = useMemo(() => {
    const wanted = query.trim().toLowerCase();
    return subscribers.filter((row) => (status === "all" || statusOf(row.id) === status) && (!wanted || `${row.email} ${meta[row.id]?.tags ?? ""}`.toLowerCase().includes(wanted)));
  }, [subscribers, meta, query, status]);

  const activeCsv = [["Email", "Joined", "Tags", "Notes"],
    ...subscribers.filter((row) => statusOf(row.id) === "active").map((row) => [row.email, row.joined, meta[row.id]?.tags ?? "", meta[row.id]?.notes ?? ""])];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl italic text-[#9a5d52]">Subscribers</h1>
          <p className="mt-1 text-sm text-[#6b5a56]">{subscribers.length} people in the Glova Club. Only active subscribers receive the newsletter.</p>
        </div>
        <ExportCsv filename="glova-active-subscribers.csv" rows={activeCsv} label="Export active subscribers CSV" />
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#dfc1b5]/60 bg-white p-3 shadow-xs">
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search e-mail or tag…" aria-label="Search subscribers" className={`${input} min-w-52 flex-1 py-2`} />
        <select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter by status" className={`${input} py-2`}>
          <option value="all">All statuses</option>
          {statuses.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-[#dfc1b5]/60 bg-white shadow-xs">
        <table className="w-full min-w-[860px] text-left text-[13px]">
          <thead className="bg-[#f7f1ee] text-[11px] uppercase tracking-wider text-[#9a5d52]">
            <tr><th className="px-3 py-2 pl-5 font-semibold">E-mail</th><th className="px-3 py-2 font-semibold">Joined</th><th className="px-3 py-2 font-semibold">Status</th><th className="px-3 py-2 font-semibold">Tags / notes</th><th className="px-3 py-2 pr-5 font-semibold">Remove</th></tr>
          </thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={5} className="px-3 py-10 text-center text-[#6b5a56]">No subscribers match.</td></tr>}
            {shown.map((row) => {
              const current = meta[row.id] ?? { status: "active", tags: "", notes: "" };
              return (
                <tr key={row.id} className="border-t border-[#f1e4df] align-top">
                  <td className="break-all px-3 py-[var(--cell)] pl-5 font-medium">{row.email}</td>
                  <td className="px-3 py-[var(--cell)] text-xs">{row.joined}</td>
                  <td className="px-3 py-[var(--cell)]">
                    <form action={setSubscriberMeta} className="flex items-center gap-2">
                      <input type="hidden" name="id" value={row.id} />
                      <input type="hidden" name="tags" value={current.tags} />
                      <input type="hidden" name="notes" value={current.notes} />
                      <select name="status" defaultValue={current.status} aria-label={`Status of ${row.email}`} className={`${input} py-1.5`}>
                        {statuses.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                      </select>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${TONE[statusOf(row.id)]}`}>{statuses.find((item) => item.id === statusOf(row.id))?.label}</span>
                    </form>
                  </td>
                  <td className="px-3 py-[var(--cell)]">
                    <button type="button" onClick={() => setEditing(editing === row.id ? null : row.id)} aria-expanded={editing === row.id} className="text-xs text-[#9a5d52] underline underline-offset-4">
                      {editing === row.id ? "Close" : current.tags || current.notes ? "Edit" : "Add"}
                    </button>
                    {editing !== row.id && (current.tags || current.notes) && <p className="mt-1 max-w-xs whitespace-pre-line text-xs text-[#6b5a56]">{[current.tags, current.notes].filter(Boolean).join(" · ")}</p>}
                    {editing === row.id && (
                      <form action={setSubscriberMeta} className="mt-2 w-72 space-y-2">
                        <input type="hidden" name="id" value={row.id} />
                        <input type="hidden" name="status" value={current.status} />
                        <input name="tags" key={`tags-${row.id}`} defaultValue={current.tags} maxLength={120} placeholder="Tags, e.g. VIP, Wholesale interest" aria-label={`Tags for ${row.email}`} className={`${input} w-full py-1.5`} />
                        <textarea name="notes" key={`notes-${row.id}`} defaultValue={current.notes} maxLength={500} rows={2} placeholder="Internal note" aria-label={`Note for ${row.email}`} className={`${input} w-full py-1.5`} />
                        <button className="rounded-full bg-[#2e1520] px-4 py-1.5 text-xs text-white">Save tags & note</button>
                      </form>
                    )}
                  </td>
                  <td className="px-3 py-[var(--cell)] pr-5">
                    <form action={deleteSubscriber}><input type="hidden" name="id" value={row.id} /><button className="text-xs text-[#b2453a] underline underline-offset-4">Delete</button></form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
