import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/AuthShell";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell>
      <h1>Forgot your password?</h1>
      <p className="muted">
        Enter your email. We send you a link to choose a new one.
      </p>
      <ForgotPasswordForm />
    </AuthShell>
  );
}
