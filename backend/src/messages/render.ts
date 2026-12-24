import type { MessageContent } from "./templates.ts";

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

export function emailText(content: MessageContent): string {
  const parts = [...content.lines];
  if (content.button) {
    parts.push(`${content.button.label}: ${content.button.url}`);
  }
  return parts.join("\n\n");
}

/** Plain tables and inline styles: the only layout every mail app shows. */
export function emailHtml(content: MessageContent, company: string): string {
  const paragraphs = content.lines
    .map((line) => `<p style="margin:0 0 14px">${escapeHtml(line)}</p>`)
    .join("");
  const button = content.button
    ? `<p style="margin:22px 0"><a href="${escapeHtml(content.button.url)}" style="background:#17694a;color:#ffffff;padding:13px 20px;border-radius:9px;font-weight:600;text-decoration:none;display:inline-block">${escapeHtml(content.button.label)}</a></p>
<p style="margin:0;color:#56635c;font-size:12px;word-break:break-all">${escapeHtml(content.button.url)}</p>`
    : "";
  return `<!doctype html>
<html lang="en"><body style="margin:0;background:#f3f5f2;font-family:Arial,sans-serif;color:#14201b;font-size:15px;line-height:1.5">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #dde3de;border-radius:12px">
<tr><td style="background:#0e2a20;color:#ffffff;padding:16px 22px;border-radius:12px 12px 0 0;font-weight:600">${escapeHtml(company)}</td></tr>
<tr><td style="padding:22px">${paragraphs}${button}</td></tr>
</table></td></tr></table></body></html>`;
}

export function textMessage(content: MessageContent): string {
  return content.text.replace("{link}", () => content.button?.url ?? "");
}

/** The copy we keep must not hold a link that lets someone in. */
export function withoutLink(text: string, content: MessageContent): string {
  return content.button
    ? text.replaceAll(content.button.url, "[private link]")
    : text;
}
