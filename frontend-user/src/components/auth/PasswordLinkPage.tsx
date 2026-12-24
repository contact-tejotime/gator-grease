import "server-only";
import Link from "next/link";
import { backendUrl } from "@/lib/backend";
import { SITE } from "@/lib/site";
import { ChoosePasswordForm } from "./ChoosePasswordForm";

type PasswordLinkPageProps = {
  purpose: "invite" | "reset";
  params: Promise<{ token: string }>;
};

/** The body of an invite or reset link: a greeting and the password form. */
export async function PasswordLinkPage({
  purpose,
  params,
}: PasswordLinkPageProps) {
  const { token } = await params;
  const response = await fetch(`${backendUrl()}/api/v1/auth/check-link`, {
    method: "POST",
    cache: "no-store",
    headers: { "content-type": "application/json", "x-gg-site": SITE },
    body: JSON.stringify({ token, purpose }),
  });

  if (response.status >= 500 || response.status === 429) {
    throw new Error(`The API answered ${response.status} for a password link.`);
  }
  if (!response.ok) {
    return (
      <>
        <h1>This link does not work anymore</h1>
        <p className="muted">
          Each link works once and for a limited time. Ask for a new one below,
          or ask the office.
        </p>
        <Link href="/forgot-password">Get a new link</Link>
      </>
    );
  }

  const { name, email } = (await response.json()) as {
    name: string;
    email: string;
  };
  return (
    <>
      <h1>{purpose === "invite" ? `Welcome, ${name}` : `Hi ${name}`}</h1>
      <p className="muted">
        {purpose === "invite"
          ? "Choose a password to start. You use it with your email to log in."
          : "Choose a new password. Your other devices are logged out."}
      </p>
      <ChoosePasswordForm purpose={purpose} token={token} email={email} />
    </>
  );
}
