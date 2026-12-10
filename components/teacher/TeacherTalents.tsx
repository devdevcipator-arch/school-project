"use client";

import TalentsBoard from "@/components/talents/TalentsBoard";
import { mySections } from "@/lib/classAttendance";
import { teacher } from "@/lib/teacher";

// Same talent directory and flow as the principal portal, limited to the teacher's own classes.
export default function TeacherTalents() {
  return <TalentsBoard sections={mySections.map((s) => s.section)} endorser={{ name: teacher.name, role: teacher.role }} />;
}
