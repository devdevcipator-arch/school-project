
import { Kpi, Ring, kpiBig as big, kpiSub as sub } from "@/components/dashboard/kpi";
import { Badge } from "@/components/dashboard/ui";
import { pendingWork, studentAttendance } from "@/lib/student";

/* ---------- KPI row ---------- */

export function KpiRow() {
  const { present, absent, leave } = studentAttendance;
  const rate = present + absent + leave ? Math.round((present / (present + absent + leave)) * 100) : 0;
  const closing = pendingWork.filter((p) => p.state === "Closes today").length;
  const quizzes = pendingWork.filter((p) => p.kind !== "Homework").length;
  const homework = pendingWork.length - quizzes;

  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:gap-6">
      <Kpi fill label="Term Attendance" icon="M8 3v3 M16 3v3 M4 7h16v13H4z M8 14l2.5 2.5L16 11">
        <div className="flex items-center gap-4">
          <Ring percent={rate} label={`${rate}% attendance this term`} />
          <div className="min-w-0">
            <p className={big}>{rate}%</p>
            <p className="mt-1.5 text-[.82rem] text-ink/60">present this term</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone="ok">Present {present}</Badge>
          <Badge tone={absent > 0 ? "danger" : "ok"}>Absent {absent}</Badge>
          <Badge tone="neutral">Leave {leave}</Badge>
        </div>
      </Kpi>

      <Kpi fill label="Pending Quizzes & Homework" icon="M9 4h6 M8 4H6v17h12V4h-2 M9 10h6 M9 14h6 M9 18h3">
        <p className={big}>
          {quizzes} <span className={sub}>quizzes</span>
          <span className="mx-2 text-ink/25">/</span>
          {homework} <span className={sub}>homework</span>
        </p>
        <div className="flex flex-wrap gap-2">
          {closing > 0 && <Badge tone="warn">{closing} closes today</Badge>}
          <Badge tone="neutral">{pendingWork.length} to do</Badge>
        </div>
      </Kpi>

    </div>
  );
}
