"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ApiForm,
  CopyLink,
  EmptyState,
  Grid,
  Notice,
  Pill,
  TextButton,
  TextField,
} from "@/components/ui";
import type { PortalUser } from "@/lib/customers";
import { useAction } from "@/lib/useAction";
import { phoneLabel } from "@/lib/user";

const STATUS = {
  active: { tone: "green", label: "Active" },
  invited: { tone: "amber", label: "Invited" },
  revoked: { tone: "neutral", label: "Revoked" },
} as const;

type Link = { name: string; url: string };

/** Logins of people at the customer: invite, revoke, restore. */
export function PortalAccess({
  customerId,
  users,
}: {
  customerId: string;
  users: PortalUser[];
}) {
  const router = useRouter();
  const { run, busy, error } = useAction();
  const [link, setLink] = useState<Link | null>(null);
  // A new key empties the form after an invite.
  const [formKey, setFormKey] = useState(0);
  const base = `/customers/${customerId}/portal-users`;

  const restore = (user: PortalUser) =>
    run<{ inviteUrl: string | null }>(
      "POST",
      `${base}/${user.id}/restore`,
      undefined,
      ({ inviteUrl }) =>
        setLink(inviteUrl ? { name: user.name, url: inviteUrl } : null),
    );

  return (
    <div className="split">
      <div className="card stack split__main">
        <h2>Portal access</h2>
        <p className="muted">
          These people see the visits, quotes, invoices and paid reports of this
          customer, and nothing else.
        </p>
        {error && <Notice tone="error">{error.message}</Notice>}
        {link && (
          <Notice tone="success">
            <div className="stack gap-8">
              <span>
                {link.name} chooses a password with this link. It works once,
                for 7 days. It is also sent by email and text when those are
                switched on.
              </span>
              <CopyLink
                key={link.url}
                label={`Invite link for ${link.name}`}
                url={link.url}
              />
            </div>
          </Notice>
        )}
        {users.length === 0 ? (
          <EmptyState title="Nobody has a login yet" />
        ) : (
          <table className="table table--cards">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Email and mobile</th>
                <th scope="col">Status</th>
                <th scope="col">Access</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td>{user.name}</td>
                  <td data-label="Email">
                    <span>
                      {user.email}
                      {user.mobile && (
                        <span className="subline">
                          {phoneLabel(user.mobile)}
                        </span>
                      )}
                    </span>
                  </td>
                  <td data-label="Status">
                    <Pill tone={STATUS[user.status].tone}>
                      {STATUS[user.status].label}
                    </Pill>
                  </td>
                  <td data-label="Access">
                    <span className="row">
                      {user.status !== "active" && (
                        <TextButton
                          disabled={busy}
                          aria-label={`${user.status === "invited" ? "New invite for" : "Restore the access of"} ${user.name}`}
                          onClick={() => void restore(user)}
                        >
                          {user.status === "invited" ? "New invite" : "Restore"}
                        </TextButton>
                      )}
                      {user.status !== "revoked" && (
                        <TextButton
                          disabled={busy}
                          aria-label={`Revoke the access of ${user.name}`}
                          onClick={() =>
                            void run("POST", `${base}/${user.id}/revoke`)
                          }
                        >
                          Revoke
                        </TextButton>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="card stack split__side">
        <h2>Invite someone</h2>
        <ApiForm<{ user: { name: string }; inviteUrl: string }>
          key={formKey}
          method="POST"
          path={base}
          body={(form) => ({
            name: form.text("name"),
            email: form.text("email"),
            mobile: form.text("mobile"),
          })}
          submitLabel="Send invite"
          onSaved={({ user, inviteUrl }) => {
            setLink({ name: user.name, url: inviteUrl });
            setFormKey(formKey + 1);
            router.refresh();
          }}
        >
          {(errors) => (
            <Grid min={180} gap={10}>
              <TextField
                label="Name"
                name="name"
                autoComplete="off"
                error={errors.name}
              />
              <TextField
                label="Email"
                name="email"
                type="email"
                autoCapitalize="none"
                autoComplete="off"
                error={errors.email}
              />
              <TextField
                label="Mobile"
                name="mobile"
                type="tel"
                autoComplete="off"
                error={errors.mobile}
              />
            </Grid>
          )}
        </ApiForm>
      </div>
    </div>
  );
}
