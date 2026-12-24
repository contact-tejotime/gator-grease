import type { Metadata } from "next";
import { Suspense } from "react";
import { ChangePasswordForm } from "@/components/auth/ChangePasswordForm";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { Grid, PageSkeleton } from "@/components/ui";
import { getCurrentUser } from "@/lib/api";
import { phoneLabel, roleLabel } from "@/lib/user";

export const metadata: Metadata = { title: "Your account" };

export default function AccountPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Account />
    </Suspense>
  );
}

async function Account() {
  const user = await getCurrentUser();
  return (
    <>
      <div className="spread">
        <div>
          <h1>Your account</h1>
          <p className="muted">{user.company.name}</p>
        </div>
        <LogoutButton />
      </div>
      <Grid min={320} align="start">
        <div className="card stack">
          <h2>Your details</h2>
          <div className="spread">
            <span className="muted">Name</span>
            <b>{user.name}</b>
          </div>
          <div className="spread">
            <span className="muted">Email</span>
            <b>{user.email}</b>
          </div>
          <div className="spread">
            <span className="muted">Mobile</span>
            <b>{user.mobile ? phoneLabel(user.mobile) : "None"}</b>
          </div>
          <div className="spread">
            <span className="muted">Access</span>
            <b>{roleLabel(user.roles)}</b>
          </div>
          <p className="muted">Wrong? The owner can change it in Settings.</p>
        </div>
        <div className="card stack">
          <h2>Change password</h2>
          <ChangePasswordForm />
        </div>
      </Grid>
    </>
  );
}
