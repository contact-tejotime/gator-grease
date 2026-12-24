import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MobileSkeleton } from "@/components/mobile/MobileSkeleton";
import { ChangePasswordForm } from "@/components/auth/ChangePasswordForm";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { getCurrentUser } from "@/lib/api";
import { homeFor } from "@/lib/site";
import { phoneLabel } from "@/lib/user";

export const metadata: Metadata = { title: "Your account" };

export default function AccountPage() {
  return (
    <Suspense fallback={<MobileSkeleton />}>
      <Account />
    </Suspense>
  );
}

async function Account() {
  const user = await getCurrentUser();
  return (
    <>
      <header className="mobile__header">
        <Link href={homeFor(user.roles)}>Back</Link>
        <h1>Your account</h1>
      </header>
      <main className="mobile__body">
        <div className="card stack gap-6">
          <b className="text-lg">{user.name}</b>
          <span className="muted">{user.email}</span>
          {user.mobile && (
            <span className="muted">{phoneLabel(user.mobile)}</span>
          )}
          <span className="muted">Wrong? Ask the office to change it.</span>
        </div>
        <div className="card stack">
          <h2>Change password</h2>
          <ChangePasswordForm />
        </div>
        <LogoutButton />
      </main>
    </>
  );
}
