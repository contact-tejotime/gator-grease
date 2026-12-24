import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { LoginForm } from "@/components/auth/LoginForm";
import { findCurrentUser } from "@/lib/api";
import { safeNext } from "@/lib/paths";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <AuthShell>
      <Login searchParams={searchParams} />
    </AuthShell>
  );
}

async function Login({
  searchParams,
}: Pick<PageProps<"/login">, "searchParams">) {
  const next = safeNext((await searchParams).next);
  if (await findCurrentUser()) redirect(next);
  return (
    <>
      <h1>Log in</h1>
      <LoginForm next={next} />
    </>
  );
}
