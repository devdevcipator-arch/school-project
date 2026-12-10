"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Pagination, Select, Toast, fieldClass, ghostBtn, ghostSm, type ToastData } from "@/components/dashboard/controls";
import { Avatar } from "@/components/teachers/parts";
import { buttonClass } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import {
  CURRENT_PERIOD,
  accounts as seed,
  periods,
  recordFor,
  shortDate,
  type FeeAccount,
  type FeeRecord,
  type FeeStatus,
} from "@/lib/fees";
import { sectionLabel, sections } from "@/lib/students";
import { downloadFeeCsv, printFeeReport, printPaymentHistory } from "./documents";
import FeeLedger from "./FeeLedger";
import { Aging, FeeStatusBadge } from "./parts";
import { sendEmailReminders, sendPortalReminders } from "@/lib/feeReminders";
import ReminderPanel, { fillMessage, reminderTemplate, type Channel } from "./ReminderPanel";

const PAGE_SIZE = 15;
const noop = () => () => {};

type Row = FeeRecord;

const severity: Record<FeeStatus, number> = { defaulter: 0, delayed: 1, partial: 2, pending: 3, paid: 4 };
const order = (r: Row) => severity[r.status] * 1e4 - r.overdueDays;

const tabs: { key: "all" | Exclude<FeeStatus, "pending">; label: string; dot?: string }[] = [
  { key: "all", label: "All Records" },
  { key: "paid", label: "Paid", dot: "bg-ok" },
  { key: "partial", label: "Partially Paid", dot: "bg-warn" },
  { key: "delayed", label: "Delayed / Overdue", dot: "bg-serious" },
  { key: "defaulter", label: "Defaulters", dot: "bg-danger" },
];

/* ---------------- Row actions ---------------- */

type Actions = {
  alerted: Set<string>;
  onLedger: (a: FeeAccount) => void;
  onAlert: (r: Row) => void;
};

const icons = {
  records: "M3 6h18v12H3z M3 10h18 M7 15h3",
  alert: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4z M10 20a2 2 0 0 0 4 0",
  sent: "M5 12l4 4 10-10",
};

function RowActions({ r, alerted, onLedger, onAlert, compact = false }: Actions & { r: Row; compact?: boolean }) {
  const s = r.account.student;
  const sent = alerted.has(s.id);
  const open = r.status !== "paid";
  const items = [
    { key: "records", label: "View Payment Records", short: "Payments", run: () => onLedger(r.account), off: false },
    { key: sent ? "sent" : "alert", label: sent ? "Fee alert sent today" : "Send Fee Alert", short: sent ? "Alert Sent" : "Send Alert", run: () => onAlert(r), off: !open || sent },
  ] as const;
  return (
    <div className="flex flex-wrap items-center gap-0.5">
      {items.map((a) => (
        <button key={a.key} type="button" onClick={a.run} disabled={a.off} title={a.label} aria-label={`${a.label}: ${s.name}`} className={`${ghostSm} disabled:pointer-events-none disabled:opacity-40 ${a.key === "sent" ? "text-ok" : ""}`}>
          <Icon d={icons[a.key]} className="size-4" />
          {!compact && <span>{a.short}</span>}
        </button>
      ))}
    </div>
  );
}

/* ---------------- Directory views ---------------- */

function FeeCard({ r, ...actions }: Actions & { r: Row }) {
  const s = r.account.student;
  return (
    <li className={`flex flex-col rounded-[18px] border bg-white p-5 transition-[box-shadow,translate] duration-300 ease-soft hover:-translate-y-0.5 hover:shadow-[0_16px_36px_rgba(6,30,41,.08)] ${r.status === "defaulter" ? "border-danger/30" : "border-ink/8"}`}>
      <div className="flex items-start gap-3">
        <Avatar name={s.name} />
        <div className="min-w-0 flex-1">
          <button type="button" onClick={() => actions.onLedger(r.account)} className="block max-w-full cursor-pointer truncate text-left text-[1rem] font-extrabold tracking-tight hover:text-primary">
            {s.name}
          </button>
          <span className="text-[.76rem] text-ink/50">
            Roll {s.rollNo} · {sectionLabel(s.section)}
          </span>
        </div>
      </div>
      <div className="mb-4 mt-3 flex flex-wrap items-center justify-between gap-2">
        <FeeStatusBadge r={r} />
        <span className="text-[.8rem] text-ink/65">
          {r.dueDate && <>Due {shortDate(r.dueDate)} · </>}
          <Aging r={r} />
        </span>
      </div>
      <div className="mt-auto flex justify-end border-t border-ink/8 pt-3">
        <RowActions r={r} {...actions} />
      </div>
    </li>
  );
}

function FeeTable({ list, ...actions }: Actions & { list: Row[] }) {
  return (
    // The table scrolls inside its own frame so the header row stays pinned.
    <div className="max-h-[72vh] overflow-auto rounded-[18px] border border-ink/8 bg-white">
      <table className="w-full min-w-[820px] text-left text-[.86rem]">
        <thead className="sticky top-0 z-10 bg-[#eef0f0] text-[.72rem] font-bold uppercase tracking-[.1em] text-ink/55 shadow-[0_1px_0_rgba(6,30,41,.08)]">
          <tr>
            <th scope="col" className="px-5 py-3.5">Student</th>
            <th scope="col" className="px-3 py-3.5">Due date</th>
            <th scope="col" className="px-3 py-3.5">Status</th>
            <th scope="col" className="px-3 py-3.5 text-right">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink/8">
          {list.map((r) => {
            const s = r.account.student;
            return (
              <tr key={s.id} className={`align-middle transition-colors hover:bg-surface/50 ${r.status === "defaulter" ? "bg-danger/3" : ""}`}>
                <td className="px-5 py-3.5">
                  <div className="flex items-center gap-3">
                    <Avatar name={s.name} />
                    <div className="min-w-0">
                      <button type="button" onClick={() => actions.onLedger(r.account)} className="cursor-pointer whitespace-nowrap text-left font-bold hover:text-primary">
                        {s.name}
                      </button>
                      <div className="mt-1 flex items-center gap-1.5 whitespace-nowrap text-[.76rem] text-ink/50">
                        Roll {s.rollNo}
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[.7rem] font-bold text-primary">{sectionLabel(s.section)}</span>
                      </div>
                    </div>
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-3.5">
                  {r.dueDate && <span className="block text-[.8rem] font-semibold">{shortDate(r.dueDate)}</span>}
                  <Aging r={r} />
                </td>
                <td className="px-3 py-3.5">
                  <FeeStatusBadge r={r} />
                </td>
                <td className="px-3 py-3">
                  <div className="flex justify-end">
                    <RowActions r={r} {...actions} compact />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------- Export menu ---------------- */

function ExportMenu({ onPdf, onCsv }: { onPdf: () => void; onCsv: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  const item = "flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[.86rem] font-semibold transition-colors hover:bg-primary/6";
  return (
    <div ref={ref} className="relative max-sm:flex-1">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={`${ghostBtn} w-full`}>
        <Icon d="M12 4v11 M7 10l5 5 5-5 M5 20h14" className="size-[18px]" />
        Export Fee Report
      </button>
      {open && (
        <div className="absolute right-0 top-[calc(100%+6px)] z-30 w-[230px] animate-fade-in rounded-2xl border border-ink/10 bg-white p-1.5 shadow-[0_20px_50px_rgba(6,30,41,.16)]">
          <button type="button" className={item} onClick={() => (setOpen(false), onPdf())}>
            <Icon d="M7 3h7l5 5v13H7z M14 3v5h5" className="size-4 text-danger" />
            PDF report (print)
          </button>
          <button type="button" className={item} onClick={() => (setOpen(false), onCsv())}>
            <Icon d="M4 5h16v14H4z M4 10h16 M4 15h16 M10 5v14" className="size-4 text-ok" />
            Excel spreadsheet (.csv)
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------------- Board ---------------- */

export default function FeesBoard() {
  // Records are read-only on this page: payments come from the accounts office and parent portal.
  const list = seed;
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<(typeof tabs)[number]["key"]>("all");
  const [section, setSection] = useState("all");
  const [periodKey, setPeriodKey] = useState(CURRENT_PERIOD);
  const [page, setPage] = useState(1);
  const [ledgerId, setLedgerId] = useState<string | null>(null);
  const [reminding, setReminding] = useState(false);
  const [alerted, setAlerted] = useState<Set<string>>(() => new Set());
  const [toast, setToast] = useState<ToastData | null>(null);
  const hydrated = useSyncExternalStore(noop, () => true, () => false);

  const closeToast = useCallback(() => setToast(null), []);
  const period = periods.find((p) => p.key === periodKey)!;

  const rows = useMemo<Row[]>(() => list.map((a) => recordFor(a, period)), [list, period]);

  // Everything except the status tab, so tab counts reflect the other filters.
  const scoped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    return rows.filter((r) => {
      const s = r.account.student;
      if (section !== "all" && s.section !== section) return false;
      if (!q) return true;
      if (`${s.name} ${s.regId}`.toLowerCase().includes(q)) return true;
      return digits !== "" && String(s.rollNo) === digits;
    });
  }, [rows, query, section]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: scoped.length };
    for (const r of scoped) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [scoped]);

  const filtered = useMemo(() => scoped.filter((r) => tab === "all" || r.status === tab).sort((a, b) => order(a) - order(b)), [scoped, tab]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const visible = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const filter = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setPage(1);
  };
  const filtersOn = query || section !== "all" || tab !== "all" || periodKey !== CURRENT_PERIOD;
  const reset = () => {
    setQuery("");
    setSection("all");
    setTab("all");
    setPeriodKey(CURRENT_PERIOD);
    setPage(1);
  };
  const scope = section === "all" ? "All classes" : sectionLabel(section);

  const popup = (ok: boolean) => !ok && setToast({ text: "Allow pop-ups for this site to open printable documents." });

  const actions: Actions = {
    alerted,
    onLedger: (a) => setLedgerId(a.student.id),
    onAlert: async (r) => {
      try {
        await sendPortalReminders([{ student: r.account.student.id, message: fillMessage(reminderTemplate(), r) }]);
      } catch (e) {
        setToast({ text: (e as Error).message });
        return;
      }
      setAlerted((s) => new Set(s).add(r.account.student.id));
      setToast({ text: `Fee reminder sent to ${r.account.student.name}'s portal.` });
    },
  };

  const sendReminders = async (to: FeeRecord[], via: Channel[], message: string) => {
    const items = to.map((r) => ({ student: r.account.student.id, message: fillMessage(message, r) }));
    const done: string[] = [];
    const problems: string[] = [];
    if (via.includes("Send to Portal")) {
      try {
        await sendPortalReminders(items);
        done.push(`${to.length} student portal${to.length === 1 ? "" : "s"}`);
      } catch (e) {
        problems.push((e as Error).message);
      }
    }
    if (via.includes("Email")) {
      try {
        const { sent, skipped } = await sendEmailReminders(items);
        done.push(`${sent} email${sent === 1 ? "" : "s"}`);
        if (skipped.length) problems.push(`${skipped.length} email${skipped.length === 1 ? "" : "s"} could not be sent.`);
      } catch (e) {
        problems.push((e as Error).message);
      }
    }
    if (done.length)
      setAlerted((s) => {
        const next = new Set(s);
        to.forEach((r) => next.add(r.account.student.id));
        return next;
      });
    setToast({ text: [done.length ? `Reminders sent: ${done.join(" and ")}.` : "", ...problems].filter(Boolean).join(" ") });
  };

  const ledgerAccount = ledgerId ? list.find((a) => a.student.id === ledgerId) : undefined;

  return (
    <main className="mx-auto flex max-w-[1500px] flex-col gap-5 px-[clamp(16px,3vw,36px)] py-6 lg:gap-6 lg:py-8">
      {/* The page title lives in the portal top bar; this row keeps the page actions. */}
      <header className="flex flex-wrap justify-end gap-2.5">
        <ExportMenu onPdf={() => popup(printFeeReport(filtered, period.label, scope))} onCsv={() => downloadFeeCsv(filtered, period.label)} />
        <button type="button" onClick={() => setReminding(true)} className={buttonClass("primary", "lg", "cursor-pointer max-sm:w-full")}>
          <Icon d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z M10 20a2 2 0 0 0 4 0" className="size-5" />
          Send Defaulter Reminders
        </button>
      </header>

      <section className="flex min-w-0 flex-col gap-4 rounded-[20px] border border-ink/8 bg-white p-4 shadow-[0_10px_30px_rgba(6,30,41,.05)] sm:p-6">
          <label className="relative">
            <span className="sr-only">Search fee records</span>
            <Icon d="M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14z M20 20l-4-4" className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-ink/45" />
            <input
              type="search"
              value={query}
              onChange={(e) => filter(setQuery)(e.target.value)}
              placeholder="Search by student name, roll no. or registration ID"
              className={`${fieldClass} w-full pl-10`}
            />
          </label>
  
          <div role="tablist" aria-label="Payment status" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {tabs.map((t) => {
              const on = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => filter(setTab)(t.key)}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[.8rem] font-semibold transition-colors ${
                    on ? "border-primary bg-primary text-surface" : "border-ink/12 text-ink/70 hover:border-accent hover:text-primary"
                  }`}
                >
                  {t.dot && <span aria-hidden className={`size-2.5 rounded-full ${t.dot}`} />}
                  {t.label}
                  <span className={`text-[.72rem] ${on ? "text-surface/70" : "text-ink/40"}`}>{counts[t.key] ?? 0}</span>
                </button>
              );
            })}
          </div>
  
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-[1fr_1fr_auto]">
            <Select label="Class & section" value={section} onChange={filter(setSection)}>
              <option value="all">All classes</option>
              {sections.map((s) => (
                <option key={s} value={s}>
                  {sectionLabel(s)}
                </option>
              ))}
            </Select>
            <Select label="Month / academic term" value={periodKey} onChange={filter(setPeriodKey)}>
              {periods.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </Select>
            <button type="button" onClick={reset} disabled={!filtersOn} className={`${ghostBtn} max-lg:col-span-2 disabled:pointer-events-none disabled:opacity-45`}>
              <Icon d="M4 4v6h6 M4.5 15a8 8 0 1 0 1.9-8.3L4 10" className="size-[18px]" />
              Reset
            </button>
          </div>
  
          <p className="text-[.8rem] text-ink/55" aria-live="polite">
            <strong className="text-ink">{filtered.length}</strong> {filtered.length === 1 ? "record" : "records"} · {period.label} · {scope}
          </p>
  
          {visible.length === 0 ? (
            <div className="grid justify-items-center gap-3 rounded-[18px] border border-dashed border-ink/15 px-6 py-14 text-center">
              <span className="grid size-14 place-items-center rounded-2xl bg-primary/8 text-primary">
                <Icon d="M7 3h7l5 5v13H7z M14 3v5h5 M10 13h6 M10 17h6" className="size-7" />
              </span>
              <p className="font-bold">No fee records match these filters</p>
              <p className="max-w-[380px] text-[.86rem] text-ink/55">Try another class or period, or search by name, roll no. or ID.</p>
              <button type="button" onClick={reset} className={ghostBtn}>
                Reset filters
              </button>
            </div>
          ) : (
            <>
              <ul className="grid gap-3 sm:grid-cols-2 lg:hidden">
                {visible.map((r) => (
                  <FeeCard key={r.account.student.id} r={r} {...actions} />
                ))}
              </ul>
              <div className="max-lg:hidden">
                <FeeTable list={visible} {...actions} />
              </div>
            </>
          )}
  
          <Pagination page={current} pages={pages} total={filtered.length} size={PAGE_SIZE} noun="records" onPage={setPage} />
      </section>

      {hydrated && ledgerAccount && (
        <FeeLedger
          key={ledgerAccount.student.id}
          account={ledgerAccount}
          record={recordFor(ledgerAccount, period)}
          onHistory={() => popup(printPaymentHistory(ledgerAccount))}
          onClose={() => setLedgerId(null)}
        />
      )}
      {hydrated && reminding && <ReminderPanel records={scoped} scope={scope} onSend={sendReminders} onClose={() => setReminding(false)} />}
      {toast && <Toast {...toast} onDone={closeToast} />}
    </main>
  );
}
