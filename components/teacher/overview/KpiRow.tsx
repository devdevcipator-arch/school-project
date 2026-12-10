import { Kpi, SplitBar, kpiBig as big, kpiSub as sub } from "@/components/dashboard/kpi";
import { Badge } from "@/components/dashboard/ui";
import type { ClassOverview } from "@/lib/teacher";

/** The snapshot metrics for the teacher's class. */
export default function KpiRow({ c }: { c: ClassOverview }) {
  const { present, absent, leave } = c.attendance;
  const total = present + absent + leave;
  const rate = total ? ((present / total) * 100).toFixed(1) : "0.0";
  const resources = c.resources.books + c.resources.guides + c.resources.materials;

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Kpi label="Today's Class Attendance" icon="M8 3v3 M16 3v3 M4 7h16v13H4z M8 14l2.5 2.5L16 11">
        <p className={big}>
          {present}/{total} <span className={sub}>present ({rate}%)</span>
        </p>
        <div className="flex flex-wrap gap-2">
          <Badge tone={absent > 0 ? "danger" : "ok"}>Absent {absent}</Badge>
          <Badge tone="neutral">On leave {leave}</Badge>
        </div>
      </Kpi>

      <Kpi label="Total Class Resources" icon="M4 5a2 2 0 0 1 2-2h5v18H6a2 2 0 0 1-2-2z M11 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7 M14 8h3 M14 12h3">
        <p className={big}>
          {resources} <span className={sub}>resources active</span>
        </p>
        <SplitBar
          parts={[
            { label: "Books", value: c.resources.books, fill: "bg-primary" },
            { label: "Guides", value: c.resources.guides, fill: "bg-accent" },
            { label: "Material", value: c.resources.materials, fill: "bg-ink/30" },
          ]}
        />
      </Kpi>
    </div>
  );
}
