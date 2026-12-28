import { Router } from "express";

/**
 * MailCRM's public endpoints (docs/mailcrm.md §Public endpoints), mounted by app.ts at
 * `/api/v1/public/mailcrm` with NO auth. Tracking pixels, clicks and unsubscribe pages (Phase 3)
 * register on this router from their own files; Phase 1 has none.
 *
 * These are opened by a browser or a mail app, not by the panel, so failures render a small HTML
 * page (`htmlPage`) instead of the JSON error envelope.
 */
export const mailcrmPublicRouter = Router();

export const escapeHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

/** A plain card page, styled like the admin panel (Inter-ish system stack, neutral greys). `body` is HTML. */
export function htmlPage(
  title: string,
  body: string,
  tone: "ok" | "error" = "ok",
): string {
  const color = tone === "ok" ? "#17694a" : "#b42318";
  const bg = tone === "ok" ? "#d9efe2" : "#fbdcdc";
  const icon =
    tone === "ok"
      ? '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/>'
      : '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>';
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${escapeHtml(title)}</title>
<style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#f3f5f2;color:#14201b;padding:24px}
.card{background:#fff;border:1px solid #dde3de;border-radius:14px;padding:40px;text-align:center;max-width:440px;box-shadow:0 1px 2px rgba(16,24,40,.05)}
.icon{width:56px;height:56px;margin:0 auto 20px;background:${bg};border-radius:50%;display:flex;align-items:center;justify-content:center}
.icon svg{width:28px;height:28px;stroke:${color}}h1{font-size:20px;font-weight:600;margin-bottom:8px}p{font-size:14px;color:#56635c;line-height:1.55}b{color:#14201b}</style>
</head><body><div class="card"><div class="icon"><svg fill="none" viewBox="0 0 24 24">${icon}</svg></div><h1>${escapeHtml(title)}</h1><p>${body}</p></div></body></html>`;
}
