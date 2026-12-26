"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Button,
  CopyLink,
  Dialog,
  Notice,
  Pill,
  TextButton,
  type Tone,
} from "@/components/ui";
import { send } from "@/lib/send";
import type { StaffMember } from "@/lib/staff";
import { roleLabel } from "@/lib/user";
import { StaffForm, type StaffSaved } from "./StaffForm";

type StaffSettingsProps = {
  staff: StaffMember[];
  /** Only the owner changes staff. Office staff see the list. */
  canEdit: boolean;
  /** The signed-in person: they cannot revoke or delete themselves. */
  ownId: string;
};

type Open =
  | { kind: "edit"; member: StaffMember }
  | { kind: "revoke"; member: StaffMember }
  | { kind: "delete"; member: StaffMember };

/** What happened last, shown above the list. */
type Outcome =
  | { tone: "success" | "error"; text: string }
  | { tone: "link"; text: string; label: string; url: string };

function statusOf(member: StaffMember): { tone: Tone; label: string } {
  if (member.status === "active") return { tone: "green", label: "Active" };
  if (member.status === "revoked") return { tone: "neutral", label: "Revoked" };
  if (member.invite?.expired) return { tone: "red", label: "Invite expired" };
  if (member.invite?.state === "not_sent") {
    return { tone: "amber", label: "Invite not sent" };
  }
  return { tone: "amber", label: "Invite sent" };
}

/** An invite always comes with its link: email and texts can be switched off. */
function inviteOutcome({ member, inviteUrl }: StaffSaved): Outcome {
  if (!inviteUrl) {
    return { tone: "success", text: `${member.name} is saved.` };
  }
  return {
    tone: "link",
    text:
      member.invite?.state === "not_sent"
        ? `${member.name} can start with this link. Nothing was sent, because email and texts are switched off. Copy the link and send it yourself. It works once, for 7 days.`
        : `The invite for ${member.name} is on its way${member.mobile ? " by email and text" : " by email"}. You can also send this link yourself. It works once, for 7 days.`,
    label: `Invite link for ${member.name}`,
    url: inviteUrl,
  };
}

/** Invite, change, revoke, restore and delete staff. */
export function StaffSettings({ staff, canEdit, ownId }: StaffSettingsProps) {
  const router = useRouter();
  const [open, setOpen] = useState<Open | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  function finish(result: Outcome) {
    setOpen(null);
    setOutcome(result);
    router.refresh();
    // The result shows above the list, which can be far up on a phone.
    window.scrollTo({ top: 0 });
  }

  /** Runs one action on a person and shows the result. */
  async function act<T>(
    member: StaffMember,
    action: "resend-invite" | "reset-link" | "revoke" | "restore" | "delete",
    describe: (data: T) => Outcome,
  ) {
    setBusyId(member.id);
    const path = `/staff/${member.id}`;
    const result =
      action === "delete"
        ? await send<T>("DELETE", path)
        : await send<T>("POST", `${path}/${action}`);
    setBusyId(null);
    finish(
      result.ok
        ? describe(result.data)
        : { tone: "error", text: result.error.message },
    );
  }

  const makePasswordLink = (member: StaffMember) =>
    act<{ resetUrl: string; hours: number }>(
      member,
      "reset-link",
      ({ resetUrl, hours }) => ({
        tone: "link",
        text: `Send this link to ${member.name}. They choose a new password with it. It works once, for ${hours} hours.`,
        label: `Password link for ${member.name}`,
        url: resetUrl,
      }),
    );

  return (
    <>
      {outcome && (
        <Notice tone={outcome.tone === "link" ? "success" : outcome.tone}>
          <div className="stack gap-8">
            <span>{outcome.text}</span>
            {outcome.tone === "link" && (
              <CopyLink
                key={outcome.url}
                label={outcome.label}
                url={outcome.url}
              />
            )}
          </div>
        </Notice>
      )}

      <div className="split">
        <div className="card stack split__main">
          <h2>Staff and portal access</h2>
          <div className="table-scroll">
            <table className="table table--cards">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Portal</th>
                  <th scope="col">Status</th>
                  {canEdit && <th scope="col">Access</th>}
                </tr>
              </thead>
              <tbody>
                {staff.map((member) => {
                  const status = statusOf(member);
                  const busy = busyId === member.id;
                  return (
                    <tr key={member.id}>
                      <td>
                        {canEdit ? (
                          <TextButton
                            aria-label={`Edit ${member.name}`}
                            onClick={() => setOpen({ kind: "edit", member })}
                          >
                            {member.name}
                          </TextButton>
                        ) : (
                          member.name
                        )}
                      </td>
                      <td data-label="Portal">{roleLabel(member.roles)}</td>
                      <td data-label="Status">
                        <Pill tone={status.tone}>{status.label}</Pill>
                      </td>
                      {canEdit && (
                        <td data-label="Access">
                          <span className="row">
                            {member.status === "invited" && (
                              <TextButton
                                disabled={busy}
                                aria-label={`Resend the invite of ${member.name}`}
                                onClick={() =>
                                  void act<StaffSaved>(
                                    member,
                                    "resend-invite",
                                    inviteOutcome,
                                  )
                                }
                              >
                                Resend
                              </TextButton>
                            )}
                            {member.status === "revoked" ? (
                              <TextButton
                                disabled={busy}
                                aria-label={`Restore the access of ${member.name}`}
                                onClick={() =>
                                  void act<StaffSaved>(
                                    member,
                                    "restore",
                                    (saved) =>
                                      saved.inviteUrl
                                        ? inviteOutcome(saved)
                                        : {
                                            tone: "success",
                                            text: `${member.name} has access again.`,
                                          },
                                  )
                                }
                              >
                                Restore
                              </TextButton>
                            ) : member.id === ownId ? (
                              <span className="muted">You</span>
                            ) : (
                              <TextButton
                                disabled={busy}
                                aria-label={`Revoke the access of ${member.name}`}
                                onClick={() =>
                                  setOpen({ kind: "revoke", member })
                                }
                              >
                                Revoke
                              </TextButton>
                            )}
                            {member.id !== ownId && (
                              <TextButton
                                danger
                                disabled={busy}
                                aria-label={`Delete ${member.name}`}
                                onClick={() =>
                                  setOpen({ kind: "delete", member })
                                }
                              >
                                Delete
                              </TextButton>
                            )}
                          </span>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="muted">
            Technicians see only their assigned jobs. Customers get their own
            portal login from the customer page.
          </p>
        </div>

        {canEdit && (
          <div className="card stack split__side" id="invite-staff">
            <h2>Invite staff</h2>
            <StaffForm
              submitLabel="Send invite"
              onSaved={(saved) => finish(inviteOutcome(saved))}
            />
            <p className="muted">Login details go out by email and text.</p>
          </div>
        )}
      </div>

      {open?.kind === "edit" && (
        <Dialog
          title={`Edit ${open.member.name}`}
          onClose={() => setOpen(null)}
        >
          <StaffForm
            member={open.member}
            submitLabel="Save"
            onSaved={(saved) => finish(inviteOutcome(saved))}
          >
            <Button variant="secondary" onClick={() => setOpen(null)}>
              Cancel
            </Button>
          </StaffForm>
          {open.member.status === "active" && (
            <div className="rule-top stack gap-6">
              <span className="muted">Forgot the password?</span>
              <Button
                variant="secondary"
                disabled={busyId !== null}
                onClick={() => void makePasswordLink(open.member)}
              >
                Make a link to choose a new one
              </Button>
            </div>
          )}
        </Dialog>
      )}

      {open?.kind === "revoke" && (
        <Dialog
          title={`Revoke the access of ${open.member.name}?`}
          onClose={() => setOpen(null)}
        >
          <p>
            {open.member.name} is logged out on every device right away and
            cannot log in again. You can restore the access later.
          </p>
          <div className="row">
            <Button
              className="btn--danger"
              disabled={busyId !== null}
              onClick={() =>
                void act(open.member, "revoke", () => ({
                  tone: "success",
                  text: `${open.member.name} has no access anymore.`,
                }))
              }
            >
              Revoke access
            </Button>
            <Button variant="secondary" onClick={() => setOpen(null)}>
              Cancel
            </Button>
          </div>
        </Dialog>
      )}

      {open?.kind === "delete" && (
        <Dialog
          title={`Delete ${open.member.name}?`}
          onClose={() => setOpen(null)}
        >
          <p>
            {open.member.name} is logged out on every device and leaves this
            list. You cannot undo this.
          </p>
          <p className="muted">
            Past visits, reports and invoices keep the name. A contract or truck
            set to {open.member.name} has nobody until you choose someone else.
            {open.member.status !== "revoked" &&
              " To stop access only for a while, use Revoke."}
          </p>
          <div className="row">
            <Button
              className="btn--danger"
              disabled={busyId !== null}
              onClick={() =>
                void act<{ keptOnRecords: boolean }>(
                  open.member,
                  "delete",
                  ({ keptOnRecords }) => ({
                    tone: "success",
                    text: keptOnRecords
                      ? `${open.member.name} is deleted. Past records keep the name.`
                      : `${open.member.name} is deleted.`,
                  }),
                )
              }
            >
              Delete
            </Button>
            <Button variant="secondary" onClick={() => setOpen(null)}>
              Cancel
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
