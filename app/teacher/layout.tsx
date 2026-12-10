import type { Metadata } from "next";
import AuthGuard from "@/components/auth/AuthGuard";
import DataGate from "@/components/auth/DataGate";
import LogoutButton from "@/components/auth/LogoutButton";
import DashboardShell from "@/components/dashboard/DashboardShell";
import NotificationBell from "@/components/principal/NotificationBell";
import TeacherProfileCard from "@/components/teacher/TeacherProfileCard";
import { teacherNav, teacherTitles } from "@/lib/teacher";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: `Teacher Portal | ${site.name}`,
  description: `${site.name} teacher portal: attendance, assessments, reports and AI assistant.`,
};

export default function TeacherLayout({ children }: LayoutProps<"/teacher">) {
  return (
    <AuthGuard>
      <DataGate role="teacher">
      <DashboardShell
        nav={teacherNav}
        portalLabel="Teacher portal"
        titles={teacherTitles}
        profile={
          <div className="flex shrink-0 items-center gap-3">
            <NotificationBell portal="teacher" />
            <TeacherProfileCard />
          </div>
        }
        footer={<LogoutButton />}
      >
        {children}
      </DashboardShell>
      </DataGate>
    </AuthGuard>
  );
}
