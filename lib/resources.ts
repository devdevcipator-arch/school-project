// Resource Hub & Digital Library: folder tree, documents and helpers.
// Stored in Supabase: resource_folders, resources, and the files in the private "resources" bucket.

import { session } from "./session";
import { supabase } from "./supabase";

export type Role = "teacher" | "student";
export type Ext = "pdf" | "docx" | "pptx" | "epub";
export type Category = "textbook" | "helping" | "past-paper" | "presentation" | "worksheet";
export type TypeFilter = "all" | "textbooks" | "worksheets" | "slides" | "past-papers";

export type Folder = { id: string; name: string; parentId: string | null; grade: number | null; subject: string | null; updated: string };

export type Resource = {
  id: string;
  title: string;
  description: string;
  ext: Ext;
  size: number;
  grade: number;
  subject: string;
  category: Category;
  folderId: string;
  uploadedBy: string;
  uploadedAt: string;
  /** Where the file is stored (bucket resources). */
  path?: string;
  /** A newly picked file, until it is uploaded. */
  file?: File;
  /** Object URL for a file picked in this session. */
  url?: string;
};

/** Upload form labels and the badge shown on each file. */
export const categoryMeta: Record<Category, { upload: string; badge: string }> = {
  textbook: { upload: "Curriculum Textbook", badge: "Official Textbook" },
  helping: { upload: "Helping Book / Notes", badge: "Reference Guide" },
  "past-paper": { upload: "Past Papers", badge: "Question Bank" },
  presentation: { upload: "Class Presentation", badge: "Lecture Slides" },
  worksheet: { upload: "Worksheet", badge: "Worksheet" },
};

export const typeFilters: { key: TypeFilter; label: string; match: Category[] }[] = [
  { key: "all", label: "All Types", match: [] },
  { key: "textbooks", label: "Textbooks / PDFs", match: ["textbook", "helping"] },
  { key: "worksheets", label: "Worksheets", match: ["worksheet"] },
  { key: "slides", label: "Slides / PPTX", match: ["presentation"] },
  { key: "past-papers", label: "Past Papers", match: ["past-paper"] },
];

export const STORAGE_LIMIT = 20 * 1024 ** 3;
export const MAX_UPLOAD = 50 * 1024 ** 2;
export const allowedExt: Ext[] = ["pdf", "epub", "docx", "pptx"];

export const subjectsForGrade = (g: number) =>
  g <= 5 ? ["English", "Urdu", "Mathematics", "General Science"] : g <= 8 ? ["English", "Urdu", "Mathematics", "General Science", "Computer Science"] : ["Mathematics", "Physics", "Chemistry", "Biology", "English", "Computer Science"];

/** Subject accent for folder icons and pills, drawn from the brand palette. */
export const subjectAccent = (subject: string | null) => {
  const map: Record<string, string> = {
    Mathematics: "bg-primary text-surface",
    Physics: "bg-accent text-white",
    Chemistry: "bg-[#3d6e71] text-white",
    Biology: "bg-ok text-white",
    English: "bg-ink text-surface",
    Urdu: "bg-[#0b2a38] text-surface",
    "General Science": "bg-[#2f7a76] text-white",
    "Computer Science": "bg-[#14445a] text-surface",
  };
  return (subject && map[subject]) || "bg-linear-135 from-primary to-accent text-surface";
};

type FolderRow = { id: string; parent: string | null; name: string; grade: number | null; subject: string | null; updated_at: string };
type FileRow = { id: string; folder: string; title: string; description: string; ext: Ext; size: number; grade: number; subject: string; category: Category; path: string; uploaded_by: string | null; uploaded_at: string };
const FILE_COLUMNS = "id, folder, title, description, ext, size, grade, subject, category, path, uploaded_by, uploaded_at";

const toFolder = (r: FolderRow): Folder => ({ id: r.id, name: r.name, parentId: r.parent, grade: r.grade, subject: r.subject, updated: r.updated_at });
const uploaderNames = new Map<string, string>();
const toFile = (r: FileRow): Resource => ({
  id: r.id,
  title: r.title,
  description: r.description,
  ext: r.ext,
  size: Number(r.size),
  grade: r.grade,
  subject: r.subject,
  category: r.category,
  folderId: r.folder,
  uploadedBy: (r.uploaded_by && uploaderNames.get(r.uploaded_by)) || "",
  uploadedAt: r.uploaded_at,
  path: r.path,
});

/** The whole school library. */
export async function loadLibrary(): Promise<{ folders: Folder[]; files: Resource[] }> {
  const [f, r, t] = await Promise.all([
    supabase.from("resource_folders").select("id, parent, name, grade, subject, updated_at"),
    supabase.from("resources").select(FILE_COLUMNS),
    supabase.from("teachers").select("auth_user, name"),
  ]);
  const error = f.error ?? r.error ?? t.error;
  if (error) throw new Error(error.message);
  for (const x of t.data as { auth_user: string | null; name: string }[]) if (x.auth_user) uploaderNames.set(x.auth_user, x.name);
  return { folders: (f.data as FolderRow[]).map(toFolder), files: (r.data as FileRow[]).map(toFile) };
}

const must = <T,>(res: { data: T | null; error: { message: string } | null }) => {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
};

export async function createFolder(f: Omit<Folder, "id" | "updated">) {
  return toFolder(must(await supabase.from("resource_folders").insert({ parent: f.parentId, name: f.name, grade: f.grade, subject: f.subject }).select("id, parent, name, grade, subject, updated_at").single()));
}

export async function updateFolder(f: Folder) {
  return toFolder(must(await supabase.from("resource_folders").update({ name: f.name, grade: f.grade, subject: f.subject, updated_at: new Date().toISOString() }).eq("id", f.id).select("id, parent, name, grade, subject, updated_at").single()));
}

/** Deletes folders (sub-folders and their files go with them) and the stored files. */
export async function deleteFolders(ids: string[], files: Resource[]) {
  must(await supabase.from("resource_folders").delete().in("id", ids));
  const paths = files.map((f) => f.path).filter((x): x is string => !!x);
  if (paths.length) await supabase.storage.from("resources").remove(paths);
}

async function putFile(file: File) {
  const path = `${session.school!.id}/${crypto.randomUUID()}/${file.name}`;
  must(await supabase.storage.from("resources").upload(path, file, { contentType: file.type || undefined }));
  return path;
}

/** Uploads a new resource (its file and its record). */
export async function uploadResource(r: Resource) {
  if (!r.file) throw new Error("No file");
  const path = await putFile(r.file);
  const row = must(
    await supabase
      .from("resources")
      .insert({ folder: r.folderId, title: r.title, description: r.description, ext: r.ext, size: r.size, grade: r.grade, subject: r.subject, category: r.category, path })
      .select(FILE_COLUMNS)
      .single(),
  ) as FileRow;
  if (session.userId) uploaderNames.set(session.userId, r.uploadedBy);
  return toFile(row);
}

/** Saves edited details, replacing the stored file when a new one was picked. */
export async function updateResource(r: Resource, old: Resource) {
  const path = r.file ? await putFile(r.file) : old.path;
  const row = must(
    await supabase
      .from("resources")
      .update({ folder: r.folderId, title: r.title, description: r.description, ext: r.ext, size: r.size, grade: r.grade, subject: r.subject, category: r.category, path })
      .eq("id", r.id)
      .select(FILE_COLUMNS)
      .single(),
  ) as FileRow;
  if (r.file && old.path) await supabase.storage.from("resources").remove([old.path]);
  return toFile(row);
}

export async function deleteResource(r: Resource) {
  must(await supabase.from("resources").delete().eq("id", r.id));
  if (r.path) await supabase.storage.from("resources").remove([r.path]);
}

/** A short-lived link to the stored file (as a download when `download` is set). */
export async function fileUrl(r: Resource, download = false) {
  if (r.url) return r.url;
  if (!r.path) return null;
  const { data } = await supabase.storage.from("resources").createSignedUrl(r.path, 300, download ? { download: r.title } : undefined);
  return data?.signedUrl ?? null;
}

export const extOf = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";

export function formatSize(bytes: number) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function ago(iso: string, now: number) {
  const d = Math.floor((now - new Date(iso).getTime()) / 86_400_000);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  if (d < 7) return `${d} days ago`;
  if (d < 30) return `${Math.floor(d / 7)} week${d < 14 ? "" : "s"} ago`;
  return `${Math.floor(d / 30)} month${d < 60 ? "" : "s"} ago`;
}

/** Ids of a folder and everything below it. */
export function subtree(folders: Folder[], id: string) {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of folders) {
      if (f.parentId && out.has(f.parentId) && !out.has(f.id)) {
        out.add(f.id);
        grew = true;
      }
    }
  }
  return out;
}

export function pathOf(folders: Folder[], id: string | null): Folder[] {
  const out: Folder[] = [];
  for (let f = folders.find((x) => x.id === id); f; f = folders.find((x) => x.id === f!.parentId)) out.unshift(f);
  return out;
}

