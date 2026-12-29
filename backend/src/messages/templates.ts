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
  admin: "admin",
  technician: "technician",
  customer: "customer",
};

/** The role as it reads in a sentence: "admin" */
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

/* ---------- The customer portal: to the office ---------- */

export function serviceRequested(input: {
  company: string;
  customer: string;
  place: string;
  note: string;
  urgent: boolean;
  /** "mornings", "afternoons" or "any time". */
  preferredTime: string | null;
  url: string;
}): MessageContent {
  return {
    template: "service_request",
    subject: `${input.urgent ? "Urgent: " : ""}Service request from ${input.customer}, ${input.place}`,
    lines: [
      input.urgent
        ? `${input.customer} asks for a visit at ${input.place}. They say it is urgent: the trap is backing up.`
        : `${input.customer} asks for a visit at ${input.place}.`,
      input.note,
      ...(input.preferredTime ? [`Best time: ${input.preferredTime}.`] : []),
    ],
    button: { label: "Open the request", url: input.url },
    text: `Service request from ${input.customer}, ${input.place}: {link}`,
  };
}

/* ---------- Visits: to customers ---------- */

export function visitBooked(input: {
  company: string;
  name: string;
  place: string;
  when: string;
  technician: string;
  moved: boolean;
}): MessageContent {
  const what = input.moved ? "has a new time" : "is booked";
  return {
    template: input.moved ? "visit_moved" : "visit_booked",
    subject: `Your visit at ${input.place} ${what}: ${input.when}`,
    lines: [
      `Hi ${input.name},`,
      `Your visit at ${input.place} ${what}: ${input.when}. ${input.technician} will come.`,
      "We send a reminder the day before, and a message when the technician is on the way.",
    ],
    text: `${input.company}: your visit at ${input.place} ${what}: ${input.when}. ${input.technician} will come.`,
  };
}

export function visitCancelled(input: {
  company: string;
  name: string;
  place: string;
  when: string;
}): MessageContent {
  return {
    template: "visit_cancelled",
    subject: `Your visit at ${input.place} on ${input.when} is cancelled`,
    lines: [
      `Hi ${input.name},`,
      `The visit at ${input.place} on ${input.when} will not take place. We will be in touch about a new time.`,
    ],
    text: `${input.company}: the visit at ${input.place} on ${input.when} is cancelled. We will be in touch about a new time.`,
  };
}

export function visitReminder(input: {
  company: string;
  name: string;
  place: string;
  when: string;
  technician: string;
}): MessageContent {
  return {
    template: "visit_reminder",
    subject: `Reminder: ${input.technician} comes to ${input.place} ${input.when}`,
    lines: [
      `Hi ${input.name},`,
      `A reminder that ${input.technician} comes to ${input.place} ${input.when}. Please keep the way to the grease trap clear.`,
    ],
    text: `${input.company}: reminder, ${input.technician} comes to ${input.place} ${input.when}.`,
  };
}

export function onMyWay(input: {
  company: string;
  name: string;
  place: string;
  technician: string;
  arrives: string;
  url: string;
}): MessageContent {
  return {
    template: "on_my_way",
    subject: `${input.technician} is on the way to ${input.place}`,
    lines: [
      `Hi ${input.name},`,
      `${input.technician} is on the way to ${input.place} and expects to arrive about ${input.arrives}.`,
    ],
    button: { label: "See the arrival time", url: input.url },
    text: `${input.company}: ${input.technician} is on the way to ${input.place}, arriving about ${input.arrives}. {link}`,
  };
}

export function timesOffered(input: {
  company: string;
  name: string;
  place: string;
  count: number;
  url: string;
}): MessageContent {
  return {
    template: "times_offered",
    subject: `Choose a time for your visit at ${input.place}`,
    lines: [
      `Hi ${input.name},`,
      `We have ${input.count} times for the visit at ${input.place}. Choose the one that suits you and it is booked at once.`,
    ],
    button: { label: "Choose a time", url: input.url },
    text: `${input.company}: choose a time for your visit at ${input.place}: {link}`,
  };
}

/* ---------- Visits: to technicians and the office ---------- */

export function jobForTechnician(input: {
  company: string;
  change: "new" | "moved" | "removed";
  place: string;
  when: string;
  address: string;
  url: string;
}): MessageContent {
  const first = {
    new: `New job: ${input.place}, ${input.when}.`,
    moved: `Moved: ${input.place} is now ${input.when}.`,
    removed: `Taken off your list: ${input.place}, ${input.when}.`,
  }[input.change];
  return {
    template: `job_${input.change}_for_technician`,
    subject: first,
    lines: [first, input.address],
    button: { label: "Open the job", url: input.url },
    text:
      input.change === "removed"
        ? `${input.company}: ${first}`
        : `${input.company}: ${first} ${input.address}. {link}`,
  };
}

export function handBackNotice(input: {
  company: string;
  technician: string;
  number: number;
  place: string;
  when: string;
  reason: string;
  note: string | null;
  url: string;
}): MessageContent {
  return {
    template: "hand_back_notice",
    subject: `${input.technician} cannot do job ${input.number}, ${input.place}`,
    lines: [
      `${input.technician} cannot do job ${input.number} at ${input.place}, ${input.when}: ${input.reason}.`,
      ...(input.note ? [`Their note: ${input.note}`] : []),
      "Give the job another time or another technician.",
    ],
    button: { label: "Decide now", url: input.url },
    text: `${input.company}: ${input.technician} cannot do job ${input.number} at ${input.place}, ${input.when}. Decide: {link}`,
  };
}

/* ---------- To the restaurant and the authorities ---------- */

/**
 * The completed grease waste manifest, sent within the state's deadline to
 * the restaurant, its county and its city. The PDF is attached.
 */
export function manifestCopy(input: {
  company: string;
  label: string;
  place: string;
  address: string;
  removedOn: string;
  disposedOn: string;
  to: "restaurant" | "county" | "city";
  yearsKept: number;
}): MessageContent {
  const years = `${input.yearsKept} year${input.yearsKept === 1 ? "" : "s"}`;
  return {
    template: "manifest_copy",
    subject: `Grease waste service manifest ${input.label}, ${input.place}`,
    lines: [
      input.to === "restaurant"
        ? `Attached is the completed grease waste service manifest ${input.label} for ${input.place}, ${input.address}.`
        : `Attached is a copy of the completed grease waste service manifest ${input.label} for ${input.place}, ${input.address}, as the state requires.`,
      `The grease waste was removed on ${input.removedOn} and disposed of on ${input.disposedOn}. It carries the signatures of the hauler, the restaurant (when it was open) and the disposal facility operator.`,
      ...(input.to === "restaurant"
        ? [`Please keep this copy on site for ${years}.`]
        : []),
    ],
    text: `${input.company}: grease waste service manifest ${input.label} for ${input.place} is attached to our email.`,
  };
}

export function invoiceReady(input: {
  company: string;
  name: string;
  label: string;
  /** "Bayside Grill, service on 23 Dec 2026", or the places of a combined invoice. */
  what: string;
  balance: string;
  /** "Due on 30 Dec 2026" or "Due on receipt". */
  due: string;
  url: string;
  reminder: boolean;
  /** The service report waits for the payment. */
  reportHeld: boolean;
  /** The customer can pay on the link, by card or from a bank account. */
  payOnline: boolean;
  /** An online payment that did not go through, as a sentence. */
  failed: string | null;
}): MessageContent {
  const how = input.payOnline
    ? "Pay by card or from your bank account with the button below. There you also find the invoice and the PDF."
    : "The link shows the invoice, how to pay and the PDF.";
  const see = input.payOnline ? "See and pay it" : "See it";
  const common = {
    button: {
      label: input.payOnline ? "See and pay the invoice" : "See the invoice",
      url: input.url,
    },
  };
  const rest = input.reportHeld
    ? `${how} Your service report is released to you as soon as the invoice is paid in full.`
    : how;
  if (input.failed) {
    return {
      ...common,
      template: "payment_failed",
      subject: `Payment did not go through, invoice ${input.label}`,
      lines: [
        `Hi ${input.name},`,
        `${input.failed} Invoice ${input.label} for ${input.what} is open: ${input.balance}. ${input.due}.`,
        rest,
      ],
      text: `${input.company}: ${input.failed} Invoice ${input.label} is open, ${input.balance}. ${see}: {link}`,
    };
  }
  return {
    ...common,
    template: input.reminder ? "invoice_reminder" : "invoice_ready",
    subject: input.reminder
      ? `Reminder: invoice ${input.label} from ${input.company}`
      : `Invoice ${input.label} from ${input.company}`,
    lines: [
      `Hi ${input.name},`,
      input.reminder
        ? `This is a reminder that invoice ${input.label} for ${input.what} is still open: ${input.balance}. ${input.due}.`
        : `Here is invoice ${input.label} for ${input.what}: ${input.balance}. ${input.due}.`,
      rest,
    ],
    text: input.reminder
      ? `${input.company}: reminder, invoice ${input.label} is open, ${input.balance}. ${input.due}. ${see}: {link}`
      : `${input.company}: invoice ${input.label} for ${input.what}, ${input.balance}. ${input.due}. ${see}: {link}`,
  };
}

/** Money given back to the card or the bank account it came from. */
export function refundMade(input: {
  company: string;
  name: string;
  label: string;
  amount: string;
  /** "Visa ending 4242". */
  to: string;
  bank: boolean;
  url: string;
}): MessageContent {
  return {
    template: "refund_made",
    subject: `Refund of ${input.amount}, invoice ${input.label}`,
    lines: [
      `Hi ${input.name},`,
      `We gave ${input.amount} of invoice ${input.label} back to ${input.to}.`,
      input.bank
        ? "Your bank usually shows it within 5 business days."
        : "Your bank usually shows it within 5 to 10 business days.",
    ],
    button: { label: "See the invoice", url: input.url },
    text: `${input.company}: we gave ${input.amount} of invoice ${input.label} back to ${input.to}. {link}`,
  };
}

/** To the office: something about an online payment needs a person. */
export function onlinePaymentNotice(input: {
  company: string;
  label: string;
  customer: string;
  problem: string;
  url: string;
}): MessageContent {
  return {
    template: "online_payment_notice",
    subject: `Online payment, invoice ${input.label}, ${input.customer}`,
    lines: [
      `Invoice ${input.label}, ${input.customer}: ${input.problem}`,
      "You find it on the dashboard under Needs you, until someone marks it as done.",
    ],
    button: { label: "Open the invoice", url: input.url },
    text: `${input.company}: invoice ${input.label}, ${input.customer}: ${input.problem} {link}`,
  };
}

export function paymentReceived(input: {
  company: string;
  name: string;
  label: string;
  amount: string;
  /** "in cash", "by check". */
  how: string;
  /** How many service reports come with it. */
  reports: number;
  url: string;
  /** The office sends the reports again. */
  again: boolean;
}): MessageContent {
  const reports =
    input.reports === 0
      ? []
      : [
          input.reports === 1
            ? "Your service report is attached. It is also on the link below."
            : `Your ${input.reports} service reports are attached. They are also on the link below.`,
        ];
  return {
    template: input.again ? "reports_again" : "payment_received",
    subject: input.again
      ? `Your service report, invoice ${input.label}`
      : `Payment received, invoice ${input.label}`,
    lines: [
      `Hi ${input.name},`,
      input.again
        ? `As asked, here again is what belongs to invoice ${input.label}, which is paid in full.`
        : `Thank you. We received ${input.amount} ${input.how} for invoice ${input.label}, which is now paid in full.`,
      ...reports,
    ],
    button: { label: "See the receipt", url: input.url },
    text: `${input.company}: invoice ${input.label} is paid in full${input.reports > 0 ? ". Your service report is ready" : ""}: {link}`,
  };
}

export function reportReady(input: {
  company: string;
  name: string;
  place: string;
  servedOn: string;
  url: string | null;
}): MessageContent {
  return {
    template: "report_ready",
    subject: `Service report, ${input.place}, ${input.servedOn}`,
    lines: [
      `Hi ${input.name},`,
      `Your service report for ${input.place} from ${input.servedOn} is attached.`,
      "Please keep it with your grease trap records.",
    ],
    ...(input.url && {
      button: { label: "See the invoice", url: input.url },
    }),
    text: `${input.company}: your service report for ${input.place} from ${input.servedOn} is attached to our email.`,
  };
}
