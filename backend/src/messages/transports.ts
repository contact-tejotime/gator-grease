import nodemailer from "nodemailer";
import type { Config } from "../config.ts";

export type OutgoingEmail = {
  to: string;
  subject: string;
  text: string;
  html: string;
};
export type OutgoingText = { to: string; text: string };

/** How messages leave the building. Null means switched off in .env. */
export type Transports = {
  email: ((message: OutgoingEmail) => Promise<void>) | null;
  text: ((message: OutgoingText) => Promise<void>) | null;
};

export function createTransports(
  config: Pick<Config, "smtp" | "twilio">,
): Transports {
  return {
    email: config.smtp && emailBySmtp(config.smtp),
    text: config.twilio && textByTwilio(config.twilio),
  };
}

function emailBySmtp(
  smtp: NonNullable<Config["smtp"]>,
): NonNullable<Transports["email"]> {
  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    auth: smtp.user ? { user: smtp.user, pass: smtp.password } : undefined,
    connectionTimeout: 15_000,
    socketTimeout: 30_000,
  });
  return async (message) => {
    await transport.sendMail({ from: smtp.from, ...message });
  };
}

/** Twilio's REST API is one form post, so their large package is not needed. */
function textByTwilio(
  twilio: NonNullable<Config["twilio"]>,
): NonNullable<Transports["text"]> {
  const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilio.accountSid)}/Messages.json`;
  const login = Buffer.from(
    `${twilio.accountSid}:${twilio.authToken}`,
  ).toString("base64");
  const senderField = twilio.from.startsWith("MG")
    ? "MessagingServiceSid"
    : "From";

  return async ({ to, text }) => {
    const response = await fetch(url, {
      method: "POST",
      headers: { authorization: `Basic ${login}` },
      body: new URLSearchParams({
        To: to,
        Body: text,
        [senderField]: twilio.from,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      const answer = (await response.json().catch(() => null)) as {
        code?: number;
        message?: string;
      } | null;
      throw new Error(
        `Twilio answered ${response.status}, code ${answer?.code ?? "none"}: ${answer?.message ?? "no reason given"}`,
      );
    }
  };
}
