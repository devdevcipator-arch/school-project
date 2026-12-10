// Announcements & Circulars: types and helpers. Notices are stored in Supabase (see components/announcements/store).

export type AudienceKey = "school" | "staff" | "students" | "classes";
export type Priority = "normal" | "important" | "urgent";
export type NoticeStatus = "published" | "scheduled" | "draft";
export type Channel = "feed" | "banner" | "sms";

export const categories = [
  "Emergency Alert",
  "Holiday / Closure",
  "Exam / Academic",
  "Administrative / HR",
  "Event / Sports",
  "General Notice",
] as const;
export type Category = (typeof categories)[number];

export const grades = Array.from({ length: 10 }, (_, i) => `Grade ${i + 1}`);

export const audiences: { key: AudienceKey; label: string; short: string; hint: string }[] = [
  { key: "school", label: "School-Wide", short: "All School", hint: "All teachers and students" },
  { key: "staff", label: "Teachers / Staff Only", short: "Staff Only", hint: "Internal faculty notice" },
  { key: "students", label: "Students Only", short: "Students Only", hint: "Students and parents" },
  { key: "classes", label: "Specific Classes", short: "Classes", hint: "Pick grade levels" },
];

export const priorities: { key: Priority; label: string; hint: string }[] = [
  { key: "normal", label: "Normal", hint: "Standard feed entry" },
  { key: "important", label: "Important", hint: "Highlighted with a yellow badge" },
  { key: "urgent", label: "Urgent / Critical", hint: "Red badge + sticky banner" },
];

export const channels: { key: Channel; label: string }[] = [
  { key: "feed", label: "Portal Feed" },
  { key: "banner", label: "Sticky Banner on Login" },
  { key: "sms", label: "Direct SMS / Email Notification" },
];

export type Attachment = {
  name: string;
  size: number;
  /** Where the file is stored (bucket notice-files). */
  path?: string;
  /** The picked file, until it is uploaded. */
  file?: File;
};

export type Notice = {
  id: string;
  title: string;
  /** Rich-text HTML authored in the composer. */
  body: string;
  audience: AudienceKey;
  /** Grades when the audience is "classes". */
  targets: string[];
  category: Category;
  priority: Priority;
  status: NoticeStatus;
  /** ISO date-time: publish time, scheduled time, or last edit for drafts. */
  date: string;
  author: string;
  attachments: Attachment[];
  channels: Channel[];
  reads: { read: number; total: number };
  pinned: boolean;
};

/** Read-receipt unit per audience, so staff notices count teachers and others count students. */
export function readUnit(a: AudienceKey) {
  return a === "staff" ? "Teachers" : a === "school" ? "Recipients" : "Students";
}


const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Locale-independent date format so server and client render the same text. */
export function formatDate(iso: string) {
  const d = new Date(iso);
  const h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, "0");
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}, ${h % 12 || 12}:${m} ${h < 12 ? "AM" : "PM"}`;
}

export function formatSize(bytes: number) {
  return bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1_000))} KB`;
}

const SAFE_TAGS = new Set(["p", "br", "ul", "ol", "li", "strong", "b", "em", "i", "u", "h3", "h4"]);

/** Keeps only the composer's formatting tags, without attributes, before rendering rich text to readers. */
export function safeHtml(html: string) {
  return html.replace(/<(\/?)([a-z][a-z0-9]*)\b[^>]*>/gi, (_, slash: string, tag: string) => (SAFE_TAGS.has(tag.toLowerCase()) ? `<${slash}${tag.toLowerCase()}>` : ""));
}

export function plainText(html: string) {
  // Block ends become spaces; inline tags vanish so "<b>PM</b>." stays "PM.".
  return html
    .replace(/<\/(p|li|div|h\d)>|<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
