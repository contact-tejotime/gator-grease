import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/AuthShell";
import { PasswordLinkPage } from "@/components/auth/PasswordLinkPage";

export const metadata: Metadata = { title: "New password" };

export default function ResetPasswordPage({
  params,
}: PageProps<"/reset-password/[token]">) {
  return (
    <AuthShell>
      <PasswordLinkPage purpose="reset" params={params} />
    </AuthShell>
  );
}
