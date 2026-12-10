"use client";

import { useSyncExternalStore } from "react";
import type { Attachment, Notice } from "@/lib/announcements";
import { session } from "@/lib/session";
import { students } from "@/lib/students";
import { supabase } from "@/lib/supabase";
import { teachers } from "@/lib/teachers";

// Notices live in Supabase (notices, notice_attachments, notice_reads, storage bucket "notice-files").
// The board edits a list in memory; saveNotices() writes what changed.
const BUCKET = "notice-files";
let list: Notice[] = [];
/** Notice ids this user has opened (read receipts). */
const opened = new Set<string>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

type Row = {
  id: string;
  author: string;
  title: string;
  body: string;
  audience: Notice["audience"];
  targets: string[];
  category: Notice["category"];
  priority: Notice["priority"];
  status: Notice["status"];
  date: string;
  channels: Notice["channels"];
  pinned: boolean;
  notice_attachments: { name: string; size: number; path: string }[];
};

/** How many people a notice reaches, for "12/30 Teachers read". */
function recipients(n: Pick<Notice, "audience" | "targets">) {
  const staff = teachers.filter((t) => !t.pending && t.status === "active").length;
  const reached = (s: (typeof students)[number]) => n.targets.includes(s.section) || n.targets.includes(`Grade ${parseInt(s.section)}`);
  if (n.audience === "staff") return staff;
  if (n.audience === "students") return students.length;
  if (n.audience === "classes") return students.filter(reached).length;
  return staff + students.length;
}

const authorName = (id: string) => (id === session.school?.id ? "Principal Office" : (teachers.find((t) => t.id === id)?.name ?? "Principal Office"));

/** Loads every notice this user may see, with attachments and (for the principal) read counts. */
export async function loadNotices() {
  const { data, error } = await supabase
    .from("notices")
    .select("id, author, title, body, audience, targets, category, priority, status, date, channels, pinned, notice_attachments(name, size, path)")
    .order("date", { ascending: false });
  if (error) throw new Error(error.message);
  const ids = (data as Row[]).map((r) => r.id);
  const reads = new Map<string, number>();
  opened.clear();
  if (ids.length) {
    const { data: rr } = await supabase.from("notice_reads").select("notice, reader").in("notice", ids);
    for (const r of rr ?? []) {
      reads.set(r.notice, (reads.get(r.notice) ?? 0) + 1);
      if (r.reader === session.userId) opened.add(r.notice);
    }
  }
  // Teacher authors are stored by login id; show their names.
  const { data: authors } = await supabase.from("teachers").select("id, auth_user").not("auth_user", "is", null);
  const byLogin = new Map((authors ?? []).map((a) => [a.auth_user as string, a.id as string]));
  list = (data as Row[]).map((r) => ({
    id: r.id,
    title: r.title,
    body: r.body,
    audience: r.audience,
    targets: r.targets,
    category: r.category,
    priority: r.priority,
    status: r.status,
    date: new Date(r.date).toISOString(),
    author: authorName(byLogin.get(r.author) ?? r.author),
    attachments: r.notice_attachments.map((a) => ({ name: a.name, size: a.size, path: a.path })),
    channels: r.channels,
    reads: { read: reads.get(r.id) ?? 0, total: recipients(r) },
    pinned: r.pinned,
  }));
  emit();
}

const empty: Notice[] = [];
/** Current notice list. */
export function useNoticeList() {
  return useSyncExternalStore(subscribe, () => list, () => empty);
}

export const readNotices = () => list;

const fields = (n: Notice) => ({
  title: n.title.trim(),
  body: n.body,
  audience: n.audience,
  targets: n.audience === "classes" ? n.targets : [],
  category: n.category,
  priority: n.priority,
  status: n.status,
  date: n.date,
  channels: n.channels,
  pinned: n.pinned,
});

/** Writes the notices that changed (added, edited, deleted) and uploads new attachments. */
async function sync(next: Notice[], prev: Notice[]) {
  const before = new Map(prev.map((n) => [n.id, n]));
  const isNew = (id: string) => !before.has(id);
  for (const n of next) {
    const old = before.get(n.id);
    if (old === n) continue;
    if (isNew(n.id)) {
      const { error } = await supabase.from("notices").insert({ id: n.id, ...fields(n) });
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase.from("notices").update(fields(n)).eq("id", n.id);
      if (error) throw new Error(error.message);
    }
    const had = new Map((old?.attachments ?? []).map((a) => [a.name, a]));
    const keep = new Set(n.attachments.map((a) => a.name));
    for (const a of n.attachments) {
      if (had.has(a.name) || !a.file) continue;
      const path = `${session.school!.id}/${n.id}/${a.name}`;
      const up = await supabase.storage.from(BUCKET).upload(path, a.file, { upsert: true });
      if (up.error) throw new Error(up.error.message);
      const { error } = await supabase.from("notice_attachments").insert({ notice: n.id, name: a.name, size: a.size, path });
      if (error) throw new Error(error.message);
      a.path = path;
      delete a.file;
    }
    const gone = [...had.values()].filter((a) => !keep.has(a.name));
    if (gone.length) {
      await supabase.from("notice_attachments").delete().eq("notice", n.id).in("name", gone.map((a) => a.name));
      await supabase.storage.from(BUCKET).remove(gone.flatMap((a) => (a.path ? [a.path] : [])));
    }
  }
  const kept = new Set(next.map((n) => n.id));
  const removed = prev.filter((n) => !kept.has(n.id));
  if (removed.length) {
    await supabase.storage.from(BUCKET).remove(removed.flatMap((n) => n.attachments.flatMap((a) => (a.path ? [a.path] : []))));
    const { error } = await supabase.from("notices").delete().in("id", removed.map((n) => n.id));
    if (error) throw new Error(error.message);
  }
}

/** Replaces the list; changes are written to Supabase in the background. Fails back to the saved list. */
export function saveNotices(next: Notice[], onError?: (e: unknown) => void) {
  const prev = list;
  list = next.map((n) => ({ ...n, reads: { ...n.reads, total: recipients(n) } }));
  emit();
  sync(list, prev).catch((e) => {
    console.error(e);
    list = prev;
    emit();
    onError?.(e);
  });
}

/** Takes a notice off the list now and deletes it once the Undo window passes. Returns Undo. */
export function removeNotice(id: string, onError?: (e: unknown) => void) {
  const prev = list;
  const gone = list.find((n) => n.id === id);
  list = list.filter((n) => n.id !== id);
  emit();
  const t = setTimeout(() => {
    if (!gone) return;
    sync(prev.filter((n) => n.id !== id), [gone]).catch((e) => {
      console.error(e);
      list = [gone, ...list];
      emit();
      onError?.(e);
    });
  }, 5500);
  return () => {
    clearTimeout(t);
    if (gone) list = [gone, ...list.filter((n) => n.id !== id)];
    emit();
  };
}

/** Opens an attachment in a new tab (signed link, valid for one hour). */
export async function openAttachment(a: Attachment) {
  if (!a.path) return;
  const win = window.open("", "_blank");
  const { data } = await supabase.storage.from(BUCKET).createSignedUrl(a.path, 3600);
  if (data?.signedUrl && win) win.location.href = data.signedUrl;
  else win?.close();
}

/** Records that the signed-in user opened a notice (read receipts). */
export function markRead(id: string) {
  if (opened.has(id)) return;
  opened.add(id);
  supabase
    .from("notice_reads")
    .insert({ notice: id })
    .then(({ error }) => error && opened.delete(id));
}
