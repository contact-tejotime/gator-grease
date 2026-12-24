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
      input.roles.includes("customer")
        ? `${input.invitedBy} gave you a login for ${input.company}. You can see your visits, quotes, invoices and reports there.`
        : `${input.invitedBy} gave you a login for ${input.company}. Your access: ${roleWords(input.roles)}.`,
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

/* ---------- To customers ---------- */

export function quoteReady(input: {
  company: string;
  name: string;
  place: string;
  total: string;
  eachVisit: boolean;
  url: string;
}): MessageContent {
  const price = `${input.total}${input.eachVisit ? " each visit" : ""}`;
  return {
    template: "quote_ready",
    subject: `Your quote from ${input.company}`,
    lines: [
      `Hi ${input.name},`,
      `Your quote for ${input.place} is ready: ${price}, tax included.`,
      "You can read it, ask a question or accept it online. The PDF is attached.",
    ],
    button: { label: "See the quote", url: input.url },
    text: `${input.company}: your quote for ${input.place} is ready, ${price}. See and accept it: {link}`,
  };
}

export function quoteAcceptedCopy(input: {
  company: string;
  name: string;
  number: number;
  place: string;
}): MessageContent {
  return {
    template: "quote_accepted_copy",
    subject: `You accepted our quote for ${input.place}`,
    lines: [
      `Thank you, ${input.name}.`,
      `You accepted the quote for ${input.place}, job ${input.number}. A copy is attached.`,
      "We send you the time of the visit next.",
    ],
    text: `${input.company}: thank you for accepting the quote for ${input.place}. We send you the time of the visit next.`,
  };
}

/** The office's own words. */
export function officeMessage(input: {
  company: string;
  number: number;
  place: string;
  text: string;
}): MessageContent {
  return {
    template: "office_message",
    subject: `${input.company}, about ${input.place}`,
    lines: input.text.split(/\n+/),
    text: `${input.company}: ${input.text}`,
  };
}

/* ---------- To staff ---------- */

export function quoteAccepted(input: {
  company: string;
  customer: string;
  name: string;
  number: number;
  total: string;
  url: string;
}): MessageContent {
  return {
    template: "quote_accepted",
    subject: `${input.customer} accepted the quote, job ${input.number}`,
    lines: [
      `${input.name} accepted the quote of ${input.total} for ${input.customer}.`,
      `Job ${input.number} is a work order now. Book the visit next.`,
    ],
    button: { label: "Open the job", url: input.url },
    text: `${input.customer} accepted the quote, job ${input.number}: {link}`,
  };
}

export function quoteQuestion(input: {
  company: string;
  customer: string;
  number: number;
  text: string;
  url: string;
}): MessageContent {
  return {
    template: "quote_question",
    subject: `${input.customer} asked about the quote, job ${input.number}`,
    lines: [`${input.customer} asks:`, input.text],
    button: { label: "Open the job", url: input.url },
    text: `${input.customer} asked about job ${input.number}: {link}`,
  };
}
