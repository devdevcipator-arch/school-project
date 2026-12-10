// Student talent & co-curricular directory: honor levels, a starter catalog of
// categories/skills, and the talent records stored in Supabase (talents and its child tables).
// Categories and skills are free text: the principal can type any new one, and every
// filter is derived from the records. The catalog below only seeds suggestions.

import { AS_OF, students, type Student } from "./students";
import { supabase } from "./supabase";

type CategoryKey = "sports" | "debate" | "arts" | "writing" | "stem";

/** Starter categories (suggestions + seed data). Talents store the category label. */
export const categories: { key: CategoryKey; label: string; short: string; icon: string }[] = [
  { key: "sports", label: "Sports & Athletics", short: "Sports", icon: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9 M12 3C9.5 5.5 8.5 8.5 8.5 12s1 6.5 3.5 9 M3.5 9h17 M3.5 15h17" },
  { key: "debate", label: "Debate & Public Speaking", short: "Debate", icon: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z M5 11a7 7 0 0 0 14 0 M12 18v3 M8 21h8" },
  { key: "arts", label: "Performing Arts & Music", short: "Arts", icon: "M9 18V5l12-2v13 M9 18a3 3 0 1 1-6 0a3 3 0 1 1 6 0z M21 16a3 3 0 1 1-6 0a3 3 0 1 1 6 0z" },
  { key: "writing", label: "Creative Writing", short: "Writing", icon: "M4 20h4L19 9l-4-4L4 16z M13.5 6.5l4 4" },
  { key: "stem", label: "STEM & Robotics", short: "STEM", icon: "M9 3h6 M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3 M7.5 15h9" },
];

const labelOf = (key: CategoryKey) => categories.find((c) => c.key === key)!.label;

export const SPORTS = labelOf("sports");
export const DEBATE = labelOf("debate");

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Icon for a category label; custom categories get a star. */
export const categoryIcon = (label: string) =>
  categories.find((c) => sameText(c.label, label))?.icon ?? "M12 3l2.2 5.3L20 9l-4.4 3.8L17 19l-5-3-5 3 1.4-6.2L4 9l5.8-.7z";

/** Tidies typed text and reuses the casing of an existing entry, so "cricket" joins "Cricket". */
export function canonical(input: string, existing: string[]) {
  const clean = input.trim().replace(/\s+/g, " ");
  return existing.find((e) => sameText(e, clean)) ?? clean;
}

export type Skill = {
  name: string;
  category: CategoryKey;
  /** Positions / specialisations shown on the primary talent tag. */
  roles: string[];
  /** Flagship competition used for achievements and history. */
  event: string;
  minGrade: number;
};

export const skills: Skill[] = [
  { name: "Cricket", category: "sports", roles: ["Captain", "Fast Bowler", "Opening Batter", "Wicketkeeper", "Spin Bowler", "All-rounder"], event: "Interschool Cricket Cup", minGrade: 4 },
  { name: "Football", category: "sports", roles: ["Striker", "Goalkeeper", "Midfielder", "Defender", "Captain"], event: "Interschool Football League", minGrade: 4 },
  { name: "Athletics", category: "sports", roles: ["100m Sprinter", "Long Jump", "Relay Anchor", "800m Runner", "High Jump"], event: "Interschool Athletics Meet", minGrade: 3 },
  { name: "Badminton", category: "sports", roles: ["Singles", "Doubles"], event: "Junior Badminton Open", minGrade: 5 },
  { name: "Table Tennis", category: "sports", roles: ["Singles", "Doubles"], event: "Interschool Table Tennis Cup", minGrade: 5 },
  { name: "Chess", category: "sports", roles: ["Board 1", "Rapid Player", "Blitz Player"], event: "Junior Chess Championship", minGrade: 3 },
  { name: "English Debate", category: "debate", roles: ["First Speaker", "Rebuttal Speaker", "Team Captain", "Closing Speaker"], event: "Interschool English Debate Championship", minGrade: 6 },
  { name: "Urdu Speech", category: "debate", roles: ["Orator", "Declamation Speaker"], event: "Urdu Declamation Contest", minGrade: 3 },
  { name: "English Speech", category: "debate", roles: ["English Orator", "Elocution Speaker"], event: "English Elocution Contest", minGrade: 1 },
  { name: "Model UN", category: "debate", roles: ["Head Delegate", "Delegate", "Chair"], event: "Lahore Model United Nations", minGrade: 8 },
  { name: "Painting", category: "arts", roles: ["Watercolour", "Oil & Acrylic", "Sketching"], event: "Young Artists Exhibition", minGrade: 1 },
  { name: "Drama", category: "arts", roles: ["Lead Actor", "Supporting Actor", "Stage Director"], event: "Interschool Drama Festival", minGrade: 4 },
  { name: "Singing", category: "arts", roles: ["Lead Vocalist", "Choir", "Qawwali Group"], event: "Youth Music Festival", minGrade: 1 },
  { name: "Instrumental Music", category: "arts", roles: ["Guitar", "Keyboard", "Tabla", "Violin"], event: "Youth Music Festival", minGrade: 4 },
  { name: "Calligraphy", category: "arts", roles: ["Urdu Calligraphy", "Arabic Calligraphy"], event: "National Calligraphy Competition", minGrade: 3 },
  { name: "English Poetry", category: "writing", roles: ["Poet", "Spoken Word"], event: "Young Writers Literary Festival", minGrade: 4 },
  { name: "Urdu Poetry", category: "writing", roles: ["Shayar", "Bait Bazi"], event: "Bait Bazi Championship", minGrade: 5 },
  { name: "Short Stories", category: "writing", roles: ["Fiction Writer", "Storyteller"], event: "Young Writers Literary Festival", minGrade: 3 },
  { name: "Journalism", category: "writing", roles: ["School Magazine Editor", "Reporter"], event: "Student Journalism Awards", minGrade: 7 },
  { name: "Robotics", category: "stem", roles: ["Team Lead", "Builder", "Programmer"], event: "National Robotics Olympiad", minGrade: 6 },
  { name: "Coding", category: "stem", roles: ["Web Developer", "Competitive Programmer", "Game Developer"], event: "Junior Coding Hackathon", minGrade: 5 },
  { name: "Science Fair", category: "stem", roles: ["Project Lead", "Researcher"], event: "Lahore Science Expo", minGrade: 4 },
  { name: "Math Olympiad", category: "stem", roles: ["Olympiad Team", "Problem Solver"], event: "Pakistan Math Olympiad", minGrade: 4 },
];


/** Suggested positions for a skill from the starter catalog (empty for custom skills). */
export const rolesFor = (name: string) => skills.find((s) => sameText(s.name, name))?.roles ?? [];

/** Suggested category for a skill typed by the principal, if the catalog knows it. */
export const catalogCategoryOf = (name: string) => {
  const k = skills.find((s) => sameText(s.name, name));
  return k ? labelOf(k.category) : undefined;
};

export type Level = "beginner" | "intermediate" | "team" | "interschool" | "champion";

/** Lowest to highest honor. */
export const levels: { key: Level; label: string; short: string }[] = [
  { key: "beginner", label: "Beginner", short: "Beginner" },
  { key: "intermediate", label: "Intermediate", short: "Intermediate" },
  { key: "team", label: "School Team Member", short: "School Team" },
  { key: "interschool", label: "Inter-School Participant", short: "Inter-School" },
  { key: "champion", label: "Champion / Gold Medalist", short: "Award Winner" },
];

export const levelOf = (key: Level) => levels.find((l) => l.key === key)!;
export const levelRank = (key: Level) => levels.findIndex((l) => l.key === key);

export type TalentEvent = {
  /** ISO date. */
  date: string;
  title: string;
  scope: "School" | "District" | "Regional" | "National";
  result: string;
  skill: string;
  category: string;
};

export type MentorRemark = { by: string; role: string; date: string; text: string };

/** A skill as recorded on a profile: free-text name plus its free-text category. */
export type SkillTag = { skill: string; category: string };

export type Talent = {
  id: string;
  student: Student;
  primary: SkillTag & { role: string };
  extra: SkillTag[];
  level: Level;
  achievements: string[];
  history: TalentEvent[];
  remarks: MentorRemark[];
};

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-03-12" to "12 Mar 2026". */
export const shortDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${months[m - 1]} ${y}`;
};

type Row = {
  id: string;
  student: string;
  level: Level;
  primary_skill: string;
  primary_category: string;
  primary_role: string;
  talent_skills: { skill: string; category: string }[];
  talent_achievements: { title: string; date: string; scope: TalentEvent["scope"]; result: string; skill: string; category: string }[];
  talent_remarks: { by_name: string; by_role: string; date: string; text: string }[];
};
const SELECT = "id, student, level, primary_skill, primary_category, primary_role, talent_skills(skill, category), talent_achievements(title, date, scope, result, skill, category), talent_remarks(by_name, by_role, date, text)";

/** Talent records the signed-in principal or teacher can see. Filled by loadTalents(). */
export const talents: Talent[] = [];

const toTalent = (r: Row): Talent | null => {
  const student = students.find((x) => x.id === r.student);
  if (!student) return null;
  const history = [...r.talent_achievements].sort((x, y) => y.date.localeCompare(x.date));
  return {
    id: r.id,
    student,
    primary: { skill: r.primary_skill, category: r.primary_category, role: r.primary_role },
    extra: r.talent_skills.filter((g) => !sameText(g.skill, r.primary_skill)).map((g) => ({ skill: g.skill, category: g.category })),
    level: r.level,
    achievements: history.map((h) => h.title),
    history,
    remarks: [...r.talent_remarks].sort((x, y) => y.date.localeCompare(x.date)).map((m) => ({ by: m.by_name, role: m.by_role, date: m.date, text: m.text })),
  };
};

export async function loadTalents() {
  const { data, error } = await supabase.from("talents").select(SELECT);
  if (error) throw new Error(error.message);
  talents.splice(0, talents.length, ...(data as Row[]).map(toTalent).filter((t): t is Talent => !!t));
}

/** Saves an endorsement (new record or additions to an existing one) and returns the record as stored. */
export async function saveEndorsement(t: Talent, isNew: boolean, events: TalentEvent[], remark: MentorRemark | null): Promise<Talent> {
  const head = { level: t.level, primary_skill: t.primary.skill, primary_category: t.primary.category, primary_role: t.primary.role };
  const q = isNew ? supabase.from("talents").insert({ student: t.student.id, ...head }) : supabase.from("talents").update(head).eq("id", t.id);
  const { data: saved, error } = await q.select("id").single();
  if (error) throw new Error(error.message);
  const id = (saved as { id: string }).id;
  const writes = [
    supabase.from("talent_skills").upsert(
      t.extra.map((g) => ({ talent: id, skill: g.skill, category: g.category })),
      { onConflict: "talent,skill" },
    ),
    events.length ? supabase.from("talent_achievements").insert(events.map((e) => ({ talent: id, title: e.title, date: e.date, scope: e.scope, result: e.result, skill: e.skill, category: e.category }))) : null,
    remark ? supabase.from("talent_remarks").insert({ talent: id, by_name: remark.by, by_role: remark.role, date: remark.date, text: remark.text }) : null,
  ];
  for (const w of writes) {
    if (!w) continue;
    const { error: e } = await w;
    if (e) throw new Error(e.message);
  }
  const { data, error: e2 } = await supabase.from("talents").select(SELECT).eq("id", id).single();
  if (e2) throw new Error(e2.message);
  const out = toTalent(data as Row)!;
  const at = talents.findIndex((x) => x.id === out.id);
  if (at >= 0) talents[at] = out;
  else talents.unshift(out);
  return out;
}

/** Every skill a talent profile covers, primary first. */
export const tagsOf = (t: Talent): SkillTag[] => [t.primary, ...t.extra];
export const skillsOf = (t: Talent) => tagsOf(t).map((g) => g.skill);
export const categoriesOf = (t: Talent) => [...new Set(tagsOf(t).map((g) => g.category))];

/**
 * Categories and skills currently in use, built from the records themselves so anything the
 * principal types shows up in the filters. Starter categories come first, then by popularity.
 */
export function catalogFrom(list: Talent[]) {
  const cats = new Map<string, number>();
  const skillMap = new Map<string, { skill: string; category: string; count: number }>();
  for (const t of list) {
    for (const c of categoriesOf(t)) cats.set(c, (cats.get(c) ?? 0) + 1);
    for (const g of tagsOf(t)) {
      const key = `${g.category}|${g.skill}`;
      const hit = skillMap.get(key);
      if (hit) hit.count++;
      else skillMap.set(key, { ...g, count: 1 });
    }
  }
  const rank = (label: string) => {
    const i = categories.findIndex((c) => c.label === label);
    return i < 0 ? categories.length : i;
  };
  return {
    categories: [...cats].map(([label, count]) => ({ label, count })).sort((a, b) => rank(a.label) - rank(b.label) || b.count - a.count || a.label.localeCompare(b.label)),
    skills: [...skillMap.values()].sort((a, b) => a.skill.localeCompare(b.skill)),
  };
}


/** Snapshot date for documents, e.g. "13 Oct 2026". */
export const AS_OF_LABEL = shortDate(AS_OF);
