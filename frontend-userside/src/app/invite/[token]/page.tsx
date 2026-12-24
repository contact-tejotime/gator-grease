import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/AuthShell";
import { PasswordLinkPage } from "@/components/auth/PasswordLinkPage";

export const metadata: Metadata = { title: "Welcome" };

export default function InvitePage({ params }: PageProps<"/invite/[token]">) {
  return (
    <AuthShell>
      <PasswordLinkPage purpose="invite" params={params} />
    </AuthShell>
  );
}
