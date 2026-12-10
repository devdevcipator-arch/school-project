import type { Metadata } from "next";
import AuthShell from "@/components/auth/AuthShell";
import WelcomeForm from "@/components/auth/WelcomeForm";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: `Welcome | ${site.name}`,
  description: `Set your password to join your school on ${site.name}.`,
};

export default function WelcomePage() {
  return (
    <AuthShell
      image="/images/hero.jpg"
      eyebrow="Welcome"
      title="Join your school workspace"
      text="Your principal invited you. Set a password to finish creating your account."
      points={["Attendance and announcements in one place", "AI-generated tests and quizzes", "Reports and assignments, always paperless"]}
    >
      <WelcomeForm />
    </AuthShell>
  );
}
