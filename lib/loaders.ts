// What each portal loads from Supabase before it renders (see components/auth/DataGate).

import { loadMySections } from "./classAttendance";
import { loadNotices } from "@/components/announcements/store";
import { loadMyReminders } from "./feeReminders";
import { loadFees } from "./fees";
import { computePrincipal } from "./principal";
import { getReports, loadReports } from "./progressReports";
import { loadLeaveRequests } from "./leaveRequests";
import { loadMe, me } from "./myAttendance";
import type { Role } from "./session";
import { loadStudentPortal, shortDate, studentNotifications, studentRecord } from "./student";
import { loadStudents, TERM_LABEL } from "./students";
import { loadTalents } from "./talents";
import { loadClassOverview, loadTeacherIdentity } from "./teacher";
import { loadTeacherAssessments } from "./teacherAssessments";
import { loadTeacherAttendance } from "./teacherAttendance";
import { loadTeachers } from "./teachers";

export async function loadPortal(role: Role) {
  await loadTeachers();
  await loadStudents();
  if (role !== "student") {
    await Promise.all([loadTeacherAttendance(), loadLeaveRequests()]);
  }
  await loadFees();
  await loadNotices();
  if (role !== "principal") await loadReports();
  if (role !== "student") await loadTalents();
  if (role === "principal") computePrincipal();
  if (role === "student") {
    await loadStudentPortal();
    // Bell: fee reminders from the principal (last 30 days).
    for (const r of await loadMyReminders()) studentNotifications.push({ text: r.message, tone: "danger", when: shortDate(r.created_at.slice(0, 10)) });
    // Bell: progress reports from the last week.
    const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
    for (const r of getReports()) {
      if (r.studentId === studentRecord.id && r.createdAt >= weekAgo) studentNotifications.push({ text: `Your ${r.timeFrame} progress report is available`, tone: "warn", when: shortDate(r.createdAt.slice(0, 10)) });
    }
  }
  if (role === "teacher") {
    loadMe();
    loadMySections();
    loadTeacherIdentity(me, TERM_LABEL.replace("Academic year ", ""));
    await loadTeacherAssessments();
    await loadClassOverview();
  }
}
