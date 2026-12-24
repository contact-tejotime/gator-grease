/** The words of every email and text. One function per message. */

export type MessageContent = {
  /** Name kept with the message, to find it again. */
  template: string;
  subject: string;
  /** Paragraphs of the email. */
  lines: string[];
  button?: { label: string; url: string };
  /** The same message as one short text. "{link}" is replaced by the link. */
  text: string;
};

const ROLE_WORDS: Record<string, string> = {
  owner: "owner",
  office: "office",
  technician: "technician",
  customer: "customer",
};

/** "office and technician" */
export const roleWords = (roles: readonly string[]) =>
  roles.map((role) => ROLE_WORDS[role] ?? role).join(" and ");

export function staffInvite(input: {
  company: string;
  name: string;
  invitedBy: string;
  roles: readonly string[];
  url: string;
  days: number;
}): MessageContent {
  return {
    template: "staff_invite",
    subject: `Your ${input.company} login`,
    lines: [
      `Hi ${input.name},`,
      `${input.invitedBy} gave you a login for ${input.company}. Your access: ${roleWords(input.roles)}.`,
      `Choose a password to start. The link works once and for ${input.days} days.`,
    ],
    button: { label: "Choose a password", url: input.url },
    text: `${input.company}: ${input.invitedBy} gave you a login. Choose a password within ${input.days} days: {link}`,
  };
}

export function passwordReset(input: {
  company: string;
  name: string;
  url: string;
  hours: number;
}): MessageContent {
  return {
    template: "password_reset",
    subject: `Choose a new ${input.company} password`,
    lines: [
      `Hi ${input.name},`,
      `Use this link to choose a new password. It works once and for ${input.hours} hours.`,
      "You did not ask for this? Then ignore this email. Your password stays the same.",
    ],
    button: { label: "Choose a new password", url: input.url },
    text: `${input.company}: choose a new password within ${input.hours} hours: {link}`,
  };
}
