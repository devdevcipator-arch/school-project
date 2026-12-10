import type { Metadata } from "next";
import TeacherTalents from "@/components/teacher/TeacherTalents";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: `Talents | Teacher Portal | ${site.name}`,
};

export default function TalentsPage() {
  return <TeacherTalents />;
}
