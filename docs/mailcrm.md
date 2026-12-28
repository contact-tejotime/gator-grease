# MailCRM

MailCRM is Gator Grease's cold-email tool, inside the admin panel (**Marketing → MailCRM**). It covers
campaigns with follow-ups, leads, a shared Inbox for replies, open and click tracking, warm-up, and the
health of every sending mailbox. Mail goes out through **the project's own Gmail login**, the one that also sends
the invoices and login links (§4).

It works exactly like the MailCRM in the TejoTime admin panel, whose code it came from (§12). That one
re-implements Quickly, an MIT-licensed Instantly-style tool, so comments in the
code sometimes name Quickly to explain a rule. The code calls the Inbox "unibox".

The section numbers matter: comments in the code point at them.

## 1. Decisions

| Topic | Decision |
|---|---|
| Who uses it | Every office admin (admin site). Technicians and customers never reach it (§3). |
| Company | One. MailCRM's tables have no company column: everything belongs to `MAILCRM_COMPANY_ID`, or to the only company there is. |
| Mail provider | **The project's own Gmail**, with its app password: SMTP to send, IMAP to read replies. No OAuth, no Zoho. |
| Mailboxes | **From the env file only:** the login in `SMTP_USER`, or the addresses in `MAILCRM_MAILBOXES` in its place. The panel can't add one or change its connection, and no password is stored in the database. |
| Starting | **A campaign sends only after Start.** The panel creates it "Not started": leads added then wait. A duplicate is not started either. The API's own default is a running campaign, for scripts. |
| Batches | **Every campaign sends in batches**, each with its own date and time, or Manual (waits for Send now) (§5A.7). |
| Automatic batches | **On by default:** batch size and times are worked out from the mailboxes' daily limits and the number of emails per lead (§5A.8). |
| Tracking links | The customer and technician site's own address, `USER_URL` (§5E.3). No tracking hostname per mailbox. |
| Mail scanners | Opens and clicks by Google's and Zoho's scanners are not counted (§5A.3). |
| "Email sent" | Never makes a notification: a campaign of 50 emails would make 50. |
| Notifications | Split by type, one pill each with its count (§5C.2). |
| Always on | There is no on/off switch. On your computer the project's login only writes to itself (§4.4). |
| API only, no screen | Webhooks, MCP setup, known IPs, backups and restore, test mode on, the time offset, AI reply labels, email verification, notification emails. They work through the API and the n8n node; the panel deliberately doesn't show them. Ask before adding a screen. |
| Not offered | Mailboxes added in the panel, sign-in with Google or Microsoft, tracking hostnames and relays, a custom verification API. They were tried and removed in the original. |

## 2. Where it lives

| Part | Path |
|---|---|
| Module | `backend/src/modules/mailcrm/`: routes and services side by side; `queue/` (planner, audit), `unibox/` (IMAP sync, replies, Inbox), `ai/`, `mail/` (SMTP, Diagnose), `lib/` (pure helpers) |
| Bridge to this backend | `platform/`: everything MailCRM needs from the project around it. `db.ts` (plain SQL on the API's own pool), `env.ts` (its settings), `company.ts` (which company, its time zone, its admins), `secrets.ts` (encryption with `APP_SECRET`), `files.ts` (backup copies in `UPLOAD_DIR`), `rate-limit.ts`, `errors.ts`, `error-handler.ts`, `validate.ts` |
| Mounting and login check | `mount.ts`, called by `src/app.ts` before the API's JSON parser |
| Start and stop | `startMailcrm()` / `stopMailcrm()` (`lifecycle.ts`), called by `src/server.ts` |
| Tables | One migration, `backend/drizzle/*_mailcrm.sql` (§6) |
| Admin panel | Pages in `admin-panel/src/app/(office)/mailcrm/`, screens in `src/components/mailcrm/`, texts in `src/components/mailcrm/shared/en.json`, server reads in `src/lib/mailcrm.ts` |
| Styles | `mailcrm.css` (hand-written: this site's look) and `screens.css` (each screen's layout), both beside the pages' `layout.tsx` |
| n8n node | `n8n-nodes-mailcrm/`, its own package with its own README |
| Tests | `backend/test/mailcrm/`, `backend/scripts/smoke-mailcrm*.mjs`, `admin-panel/e2e/mailcrm.spec.ts` (§11) |

**It is written differently from the rest of the backend**, because it came whole from another project:
plain Express routers, `zod/v3` for request checks, SQL text instead of Drizzle, and its own job runner
instead of pg-boss. Keep that style inside `modules/mailcrm` and don't mix the two: its request schemas
are zod 3, and its error answers have their own shape (§7).

## 3. Access

`mount.ts` checks before any body or data is read:
- no login on the admin site: 401;
- logged in, but not an admin of the office (technician, customer, a read-only login): 403;
- an admin of another company, or no company known yet: 404.

`test/mailcrm/access.test.ts` walks **every** route with a guest, a technician, a customer and another
company's admin. A route added later is checked by itself.

Three groups of addresses, all under `/api/v1`:

| Prefix | For | Login |
|---|---|---|
| `/mailcrm/*` | The panel | Office admin's cookie |
| `/mailcrm-api/*` | Scripts, n8n, MCP | An API key (§5E.1) |
| `/public/mailcrm/*` | People who get the emails: open pixel, links, unsubscribe | None; a secret token in the address |

The backend has no public address, so the last two are reached through the **user site**, which passes
`/api/v1/*` on. For `/mailcrm-api/` its proxy also passes `Authorization`, `X-API-Key` and
`MCP-Protocol-Version` (`frontend-user/src/app/api/v1/[...path]/route.ts`).

The log holds only the group, such as `/api/v1/public/mailcrm/*`, never the full address: tracking and unsubscribe
links are secrets.

## 4. Mailboxes (Gmail)

MailCRM sends through **the email login the project already has**. Nothing has to be filled in for it:

| | From | |
|---|---|---|
| Address, login and app password | `SMTP_USER`, `SMTP_PASSWORD` | `SMTP_USER` must be an email address |
| First sender name | the name in `MAIL_FROM` | Only when the mailbox is made; the panel's is kept after that |
| Sending | `SMTP_HOST`, `SMTP_PORT` | 465 is SSL, 587 STARTTLS |
| Replies and bounces | `MAILCRM_IMAP_HOST`, `MAILCRM_IMAP_PORT` | Not set: `imap.gmail.com` for Gmail, port 993. Set but blank: send only |

`SMTP_HOST` empty switches off all email, MailCRM's too: the mailbox is then detached (§4.1).

**It is a shared mailbox.** The invoices, reminders and login links go out through the same Gmail account:
- MailCRM reads its inbox, first the last 7 days and then everything new, and every office admin sees that
  mail under Inbox → All mail. `MAILCRM_IMAP_HOST=` (blank) switches reading off, and with it stop on reply.
- Its daily limit is shared (§4.2), and if Google blocks the account for spam, those emails stop as well.

An account of its own for outreach avoids both: put it in `MAILCRM_MAILBOXES`.

### 4.1 Other mailboxes, from env

```
MAILCRM_MAILBOXES=[{"email":"hello@example.com","name":"Dana at Gator Grease","password":"<app password>"}]
```

These take the place of the project's login. One line of JSON, one entry per address. `email` and `password`
are required, `name` is the sender name. Any other field, a bad entry or a repeated address stops the API at
start, naming the entry and never its value. `[]` means no mailbox at all. They use the project's mail server
unless `MAILCRM_SMTP_HOST` and `MAILCRM_SMTP_PORT` name another; the project's own password never goes to that one.

At every start (`env-mailboxes.ts`):
- a new address becomes a mailbox with 50 emails a day, 5 minutes apart, up to 3 minutes of random delay;
- an entry's `name` updates the sender name; limits, warm-up, signature and pausing are set in the panel and kept;
- an address that left env becomes **detached**: paused, its leads paused, its planned sends cleared, its
  history kept. Putting it back re-attaches it, still paused. Only a detached mailbox can be deleted.

To add or remove one, edit env and restart the backend.

### 4.2 Setting up Gmail

1. **App password:** Google Account → Security → 2-Step Verification on, then App passwords. The project's login has one.
2. **IMAP** is always on for a personal Gmail account. In Google Workspace an admin can switch it off.
3. **DNS:** nothing for an address at gmail.com. An address on your own domain needs SPF, DKIM and DMARC.
4. **Check:** Settings → Mailbox → Test connection, Diagnose, Send test email.

Gmail takes about **500 emails a day** from an account and then refuses for 1 to 24 hours. Its rules forbid unsolicited
commercial mail, and Google may switch an account off for it. So keep MailCRM's limit low (50 a day is the default), use
warm-up, and write only to people with a reason to hear from you.

**What Gmail's answers do** (`mail/smtp.ts` `classifySmtpError`, `unibox/parse.ts` `isFinalBounce`):

| Gmail says | MailCRM |
|---|---|
| Daily limit reached (550 5.4.5), too fast or too many sign-ins (4.7.x) | Keeps the lead and tries again an hour later. Three times in a row raise an alert |
| Another temporary answer (4xx) | Keeps the lead and tries again |
| Taken for spam, or the account may not send (5.7.x) | Keeps the lead, pauses the mailbox and raises an alert with Gmail's words |
| Wrong password | Keeps the lead, pauses the mailbox and raises an alert |
| No such address, or a report that delivery failed | Marks the lead bounced |
| A report that delivery is delayed, or that our own limit was reached | Nothing: the lead stays as it is |

US law (CAN-SPAM) wants a real postal address and a working way to opt out in every marketing email. Put
the address in the mailbox's **signature** and use `{{signature}}` in the emails. Put `{{unsubscribe_link}}`
in the text too: **the visible link is not added by itself**, only the mail app's own unsubscribe button is.

### 4.3 Limits, warm-up and pausing

- **Limits:** emails a day (1–1000), minutes between two emails (1–120), random extra delay (0–10 min).
- **Warm-up:** today's limit = min(start + days × step, the daily limit). It switches itself off once it
  reaches the limit. Pausing the mailbox freezes the day count.
- **Pause** asks what happens to its leads: they wait, or move to other mailboxes. **Resume** releases
  only the leads this mailbox paused.

### 4.4 Tests, Diagnose and test sends

- **Test connection:** an SMTP login, and an IMAP login that opens INBOX.
- **Diagnose:** a stage by stage probe (DNS, TCP, TLS, EHLO, login, sender, recipient, data, IMAP) with the
  server's own lines, credentials hidden. If the other TLS mode works, it says which port to set.
- **Send test email:** a real email, the same path campaigns use.
- Diagnose and test sends wait 20 seconds between two runs of a mailbox (429 `COOLDOWN`, `retryAfter`).
- **`MAILCRM_TEST_TO`** sends every email to that one address instead, with the real recipient in
  `X-MailCRM-Original-To`.
- **Unless `NODE_ENV` is `production`** (the backend's Docker image sets it), the project's own login never writes to a
  lead: with `MAILCRM_TEST_TO` blank, every email goes to the mailbox itself. Health says so. Mailboxes in
  `MAILCRM_MAILBOXES` do write to leads from anywhere, so set `MAILCRM_TEST_TO` with them.

## 5. The clock and background jobs

- **One clock:** `mailcrmNow()` (`time.ts`) is the only "now" the engine uses.
- **Jobs:** rows of `mailcrm_job`, claimed with `for update skip locked`, so a restart loses nothing.
  - A lease of 90 s with a 20 s heartbeat; a tick every 10 s; retries back off from 30 s.
  - One queued or running job per dedupe key; a repeat of a running one asks for a re-run.
  - Queue rebuilds go first. Finished jobs are deleted after 7 days.
- **Kinds:** `recalculate_global`, `recalculate_campaign`, `recalculate_reserve` (newly added leads only),
  `queue_horizon_extend` (daily), `queue_audit` (every 12 h), `csv_import`, `detect_providers`,
  `release_due_batches`, `replan_auto_batches`, `notification_dispatch`, `retention_sweep` (03:15 in the
  company's time zone), `ai_classify_reply`, `verify_leads`, `webhook_delivery`.
- A kind without a handler is failed for good; a unit test checks that every kind a route asks for has one.
- **Run one API process only.** The sender's timers, the Inbox's live stream and the rate limits live in it.

## 5A. Sending

### 5A.1 The queue (`queue/placement.ts`, `queue/planner.ts`)

Every email is planned ahead as a **slot** (`mailcrm_queue_slot`): one per lead per remaining step, on one
mailbox, at one second.
- **Window:** the campaign's sending days and hours, in its time zone. Wait days count sending days only.
- **Mailbox:** a lead keeps one mailbox. New leads start round-robin and look up to 30 sending days ahead.
  A mailbox never holds more than its daily limit, and its slots are its minutes apart, plus random delay.
- **Follow-ups** go their wait days after the previous slot or send. A full day moves one to the next.
- **A/B variants** are picked when the slot is planned. **Personalized steps** wait for the lead's own copy.
- **Strategy** (Settings): `priority` fills campaigns in order, `round_robin` shares the capacity.
- **Engine:** `v2` (default) plans 45 days ahead, extended daily; `legacy` has no horizon.
- Every change to steps, leads, mailboxes, limits, window or pause asks for a rebuild, which runs as a job.

### 5A.2 The sender (`send-worker.ts`)

Every minute it takes the slots due in the next 60 seconds and starts a timer for each. One send at a time
per mailbox (a lock across processes), 8 at once in all. Checks, in this order:

| # | Check | Result |
|---|---|---|
| 1 | Mailbox paused, its login refused in the last 15 minutes, or Gmail's own limit reached in the last hour | keep |
| 2 | Campaign paused | keep |
| 3 | Lead can't be sent to (status, interest, verification, a pause) | drop |
| 4 | Outside the window | keep |
| 5 | Daily limit reached, counted on the campaign's local day, announced once a day | keep |
| 6 | Less than the mailbox's wait since its last send, announced once a day | keep |
| 7 | Stop on reply, and the lead replied | drop |
| 8 | No password in env | keep |
| 9 | The pre-send hook says hold or deny (§5A.4) | keep / pause and drop |

- **The email:** subject, body, preview text and sender name filled with the lead's fields, `{{random}}`
  choices and `{{signature}}`. A follow-up with an **empty subject** is a reply in the same thread, with the
  first email quoted. `List-Unsubscribe` headers, one-click included.
- **Logged before it is sent**, so it counts toward the limit for any other sender, and a step that has a
  log row is never sent twice, whatever a restart interrupts.
- **Outcomes:** sent → "contacted", or "completed" after the last step. Refused recipient → "bounced". Refused
  login, or an email taken for spam → the mailbox pauses itself. Anything else → tried again; three in a row raise an
  alert. Gmail's answers one by one: §4.2.

### 5A.3 Tracking and unsubscribe (`tracking.routes.ts`)

| Under `/api/v1/public/mailcrm` | What it does |
|---|---|
| `GET /o/:token` | The open pixel. Always the image, never cached, readable from any site. Once per address per 5 s. |
| `GET /c/:token` | Records the click, then a 302 to the real link. Unknown: 404. |
| `GET /u/:token` | Unsubscribes at once and shows a page. `/u/preview` (previews and test sends) changes nothing. |
| `POST /u/:token` | One-click unsubscribe from the mail app (RFC 8058). |

Tracking opens and clicks is **off** on a new campaign; it is a campaign setting.

**Scanners are not counted** (`mail-scanners.ts`): Google's delivery scanner, known by its made-up browser
name, for opens and clicks; Zoho's own networks for clicks, because Zoho Mail follows the links in every email
that lands in one of its mailboxes. They still get the image or the redirect. Other companies' scanners and Apple
Mail Privacy Protection are not recognized, so rates can still run high.

### 5A.4 Pre-send hook (`pre-send-hook.ts`, Settings → Integrating)

Before an email goes out, MailCRM can ask one address of yours. `POST` with
`{event:"pre_send", version:1, timestamp, lead:{id,email}, campaign:{id,name}}`, signed
`X-MailCRM-Signature: v1=<HMAC-SHA256 of "<timestamp>.<body>">` when a secret is set. 3 seconds, no redirects,
https only (or http to localhost). The answer is `{"decision":"allow"|"hold"|"deny", "reason"?,
"retry_after_seconds"?}`. If it can't answer, the setting **on error** decides. Never asked in test mode.

### 5A.5 Test mode

Switched on through the API (`POST /settings/test-mode`); a banner on every page says so and turns it off.
Sends are planned and logged but **nothing is delivered**, and some opens, clicks and replies are made up.

### 5A.6 Queue audit (`queue/audit.ts`, `queue/validate.ts`)

- Every 12 hours, or on **Run audit now**, the stored slots are checked against the rules the planner and
  the sender follow. Findings open an incident; a clean run closes it.
- `shadow` (default) only reports. `repair` may rebuild with the legacy engine and keep the result only if it
  is strictly better; three of those in 7 days, or a failed rebuild, switch the engine to `legacy` until
  someone switches it back.
- **Validate queue** (Schedule) checks on demand, by campaign and mailbox.

### 5A.7 Batches (`batches.service.ts`, `batch-schedule.ts`)

A campaign's leads are cut into batches in the order they were added. New leads fill the last batch not yet
sent, then make new ones.
- **Its time** is when its leads become plannable; they then go at the mailboxes' own pace. By default
  Batch 1 goes at the window's start, today if that is still to come, and each later batch on the next sending day.
  **Manual** has no time and waits for **Send now**.
- **Releasing:** a check every 60 seconds releases due batches of running campaigns. Nothing is released while a
  campaign is not started or paused; Start and Resume release what came due meanwhile. Send now on a campaign
  that isn't running is 409 `CAMPAIGN_NOT_RUNNING`; on a batch already gone, 409 `BATCH_RELEASED`.
- Batches don't wait for each other. When room is short, earlier batches go first.
- **Save and reschedule the rest** puts every later batch on the next sending days.
- Changing the size cuts only the batches not yet sent again. Changing the time zone keeps local times.
- `RELEASED_SQL` in the planner's one lead query is the only gate: the sender needs no check of its own.

### 5A.8 Automatic batches (`planAutoBatches`, `replanAutoBatches`)

**Why:** at one batch a day, a campaign's steady load is batch size × emails per lead. Batches of 500 with five
emails each make 2,500 emails a day; a mailbox allowed 990 falls behind for good.
- **Size** = 90% of the mailboxes' daily capacity ÷ emails per lead (990 → 891 → 178 for five emails). The 10%
  is room for a follow-up that slips a day. Warm-up makes it smaller by itself.
- **Time:** each batch goes on the first sending day on which all of its emails fit beside what is already planned.
- **Taken back:** leads of a batch that went by its time on an earlier day and never got a first email are planned
  again. A batch sent with Send now is left alone.
- **When:** after every queue rebuild, when leads are added or batches released, when Auto is switched on, at start and hourly.
- While it is on, a time edit is 409 `BATCH_AUTO` and the size field is hidden; Send now still works. Turned off, the
  campaign keeps the last size and §5A.7 applies.

## 5B. Replies and the Inbox

### 5B.1 Reading the mailboxes (`unibox/sync.ts`)

- INBOX only, opened read-only. The first sync reads 7 days, later ones everything new, 200 messages a run,
  oldest first. Every 5 minutes by default (Settings → Setup, 1–60), or **Sync now**. **Show older** reads further back.
- A server out of reach is reported once nothing has synced for 30 minutes or three runs, and once per outage. A
  refused login, or a mailbox that never synced, is reported at once.

### 5B.2 Replies and bounces (`unibox/inbound.ts`)

Each new message, in order:
1. its thread, by In-Reply-To and References;
2. a **bounce report** marks the lead bounced everywhere and drops its planned sends, unless it only says that delivery
   is delayed or that our own limit was reached (§4.2). It never counts as a reply;
3. mail **from a lead** (by address, or by the thread): one reply per campaign, planned sends dropped if the campaign
   stops on reply, the thread unread and **needing a reply**;
4. anything else is kept as other mail.

What MailCRM sends is written to the Inbox as it goes out; the Sent folder is never read.

### 5B.3 The Inbox (`unibox/unibox.service.ts`, `unibox/broker.ts`)

- Leads only, all mail, or **Needs reply · N**; a lead-status filter; 25 at a time.
- **Needs reply** goes on with every reply from a lead, and off when someone answers from the Inbox or clicks **No reply
  needed**. Reading the thread, or a campaign's own follow-up, leaves it on. A reply sent from Gmail itself
  is not seen, so that thread waits for the click.
- Live updates over server-sent events (`GET /unibox/events`), with a re-read each minute in case the stream drops.

### 5B.4 Leads across campaigns (`leads.service.ts`, `interactions.ts`)

Search, status and interest filters, the **Bounced & invalid** list, bulk actions on a selection or on all that
match, CSV export, and **recover**: a corrected address makes the lead active again everywhere. Deleting a lead
deletes its enrollments, sends, replies and notifications; its Inbox threads stay.

## 5C. Analytics, notifications and health

### 5C.1 Analytics (`analytics.service.ts`)

- Days are cut at the viewer's midnight (`tz`), or the company's without it.
- Open and click rates are the share of emails sent in the range that were opened or clicked, so never over 100%.
  "Unique" opens and clicks are addresses per day, the dashed lines.
- A reply counts unless the lead's interest is out-of-office or auto-reply.
- The page has range presets, a campaign picker, three figures, the daily chart with its table, and the campaign
  table. A campaign's own tab adds step analytics and its sent emails with 8 filters.

### 5C.2 Notifications (`notifications.service.ts`)

- Every event except `email.sent` becomes one notification per office admin, written by a job.
- One pill per type with its count. A picked type has **Mark these as read** and **Delete these**; both act on exactly
  what the list shows. The API refuses a bulk delete without a type.
- The unread count is on the tab and in the sidebar, with unread lead replies.
- Notification emails exist in the API (`/notifications/config`) and are off.

### 5C.3 Health (`health.service.ts`, `health-checks.ts`)

Five checks: sending, mailbox status, Inbox and replies, active settings (test mode, `MAILCRM_TEST_TO`), and the
scheduling engine. Each lists its problems with a "Fix it" link, and can be muted in this browser.

### 5C.4 Retention (`retention.ts`)

Each night: opens and clicks older than 365 days and notifications older than 90 days are deleted.

## 5D. AI, verification, webhooks and known IPs

These have no screen (§1). Use an API key, the n8n node, or the routes in §7.

### 5D.1 AI reply labels (`ai/classifier.ts`)

Off until switched on with `POST /settings/ai/reply_classifier {"enabled":true}`, which tests the connection first. A
lead's reply is labeled interested, not interested, unsubscribed, out of office, wrong person or auto-reply.
Unsubscribed and wrong person end the lead's sending; the others set its interest. Groq answers
(`GROQ_API_KEY`, `GROQ_MODEL`); Google AI (`GEMINI_API_KEY`) takes over while Groq is limited or down. Either key is enough.
Only replies that arrive while it is on are labeled.

### 5D.2 Email verification (`verification.ts`)

Off until switched on with `POST /settings/email-verification {"enabled":true}`. Mailtester Ninja checks an address
(`MAILCRM_MAILTESTER_API_KEY`). Invalid or risky addresses are never sent to; an answer without a verdict is "unknown"
and is sent as usual. Five failures in a row stop the run.

### 5D.3 Webhooks (`webhooks.ts`)

Any of the 18 events to your own https address, signed like the pre-send hook, tried 5 times with the same
`delivery_id`. The secret is stored encrypted and never returned.

### 5D.4 Known IPs (`known-ips.ts`)

Opens and clicks from the office's own addresses aren't counted. While an admin uses MailCRM, the panel registers their
address for 7 days.

## 5E. Operations

### 5E.1 API keys (`api-keys.ts`, `api-mount.ts`)

Settings → Integrating → API keys. The same routes as the panel's, at `<user site>/api/v1/mailcrm-api/*`, with
`X-API-Key: mc_…` or `Authorization: Bearer mc_…`.
- Shown once. Only its first 12 characters and a keyed hash are stored.
- It acts as the admin who made it, and stops working when that person stops being an active admin.
- 18 scopes in 10 areas, read or write. No key can make keys or restore a backup, and a route that isn't in the scope
  map is closed to keys.
- 600 requests a minute per key; 30 wrong keys per 10 minutes per address.

### 5E.2 MCP (`mcp.ts`)

`POST <user site>/api/v1/mailcrm-api/mcp` with an API key, for AI tools: `list_leads`, `get_lead`, `update_lead`,
`delete_lead`, `add_campaign_leads`. Only the tools the key's scopes allow are listed. A browser page may call it only
from one of the two sites.

### 5E.3 Where tracking links point (`config.ts`)

The pixel, links and unsubscribe links use `MAILCRM_PUBLIC_BASE_URL`, or `USER_URL` when it is blank. The admin site works
too, but the user site is the one the public already sees. On your computer that is `http://localhost:3001`,
which no mail app can reach: opens and clicks count only on a server.

### 5E.4 Addresses behind proxies (`client-ip.ts`)

`MAILCRM_TRUSTED_PROXIES` blank: the address the rest of the API uses (`TRUST_PROXY`). Set it (addresses or CIDRs) only
behind another proxy such as Cloudflare, so its headers are believed from there and nowhere else.

### 5E.5 Backups (`backup.ts`, `backup-format.ts`, `backup-cron.ts`)

MailCRM's own data only, as one `.mcbk` file, optionally encrypted with a password. Copies are kept in
`UPLOAD_DIR/mailcrm/backups`, the newest 10. Schedule, run, list and download through the API with the `backup` scopes.
Restore replaces every MailCRM table and needs an admin's own login. Back up the whole database as before; this is an extra.

### 5E.6 The n8n node (`n8n-nodes-mailcrm/`)

15 resources, 123 operations, on the API-key routes. Its README says how to install it.

### 5E.7 Help, tour and deliverability tips

The Help menu has the app tour (which opens by itself on the first visit in a browser), the deliverability tips page, and
About.

## 6. Data and secrets

31 tables, all prefixed `mailcrm_`, all made by one migration. They are not in the Drizzle schema, so
`npm run db:generate` leaves them alone; a change to them is a custom migration
(`npx drizzle-kit generate --custom --name <name>`) with SQL that can run twice.

| Area | Tables |
|---|---|
| Settings, mailboxes | `mailcrm_setting`, `mailcrm_mailbox`, `mailcrm_mailbox_health`, `mailcrm_sync_state` |
| Leads and campaigns | `mailcrm_lead`, `mailcrm_campaign`, `mailcrm_campaign_mailbox`, `mailcrm_step`, `mailcrm_step_variant`, `mailcrm_campaign_lead`, `mailcrm_campaign_batch`, `mailcrm_custom_email`, `mailcrm_import_file` |
| Queue and sending | `mailcrm_queue_slot`, `mailcrm_email_log`, `mailcrm_job`, `mailcrm_queue_incident` |
| Tracking | `mailcrm_tracked_link`, `mailcrm_email_open`, `mailcrm_email_click`, `mailcrm_unsub_token`, `mailcrm_known_ip` |
| Inbox | `mailcrm_lead_reply`, `mailcrm_thread`, `mailcrm_message`, `mailcrm_attachment` |
| Integrations | `mailcrm_webhook`, `mailcrm_notification`, `mailcrm_notification_config`, `mailcrm_api_key` |

`mailcrm_tracking_domain_pending` and the `beacon_*` and `tracking_domain` columns are unused (§5E.3).

**Secrets:** mail passwords are only in env. Webhook secrets, the hook's secret and backup passwords are encrypted with a
key made from `APP_SECRET`: change it and they must be saved again, and every API key must be made again. Answers say
whether a secret is set, never the secret. Leads' names and addresses are stored as plain text, because they are searched.

## 7. API

All under `/api/v1/mailcrm`, for office admins, and under `/api/v1/mailcrm-api` with a key. Bodies and answers are
camelCase. An error is `{ "error": { "code", "message", "details"? } }`.

| Area | Routes |
|---|---|
| Mailboxes | `GET /mailboxes` · `GET·PATCH·DELETE /mailboxes/:id` · `GET …/usage` · `POST …/pause`, `…/unpause`, `…/test`, `…/send-test` · `GET /smtp/accounts`, `/smtp/mailboxes/:id` · `POST /smtp/mailboxes/:id/diagnose` |
| Campaigns | `GET·POST /campaigns` · `GET /campaigns/options`, `/campaigns/has-leads` · `POST /campaigns/reorder` · `GET·PATCH·DELETE /campaigns/:id` · `POST …/duplicate`, `…/preview`, `…/send-test`, `…/reconcile-personalized` |
| Steps | `GET·POST …/steps` · `PATCH·DELETE …/steps/:stepId` · `POST …/use-fallback` · `GET·POST …/variants` · `PATCH·DELETE …/variants/:variantId` |
| Campaign leads | `GET …/leads`, `/leads/page`, `/leads/counts`, `/leads/export`, `/leads/verification-status` · `POST …/leads`, `/leads/import`, `/leads/import/async`, `/leads/bulk-remove`, `/leads/verify`, `/leads/detect-providers` · `GET …/leads/import/:jobId` · `PATCH·DELETE …/leads/:leadId` · `PATCH …/leads/:leadId/custom-email/:stepId` |
| Batches | `GET …/batches` · `PATCH …/batches/:batchId` `{date, time, rest?}` · `POST …/batches/:batchId/send` |
| Queue, schedule | `GET …/queue`, `…/queue/summary` · `POST …/recalculate-queue` · `GET /schedule/sent[/:id]`, `/schedule/scheduled[/:id]`, `/schedule/stats`, `/schedule/status` · `POST /schedule/recalculate-all[?sync=true]`, `/schedule/validate-queue` |
| Leads | `GET /leads`, `/leads/page`, `/leads/counts`, `/leads/export` · `GET·PATCH·DELETE /leads/:id` · `GET /leads/:id/history`, `/replies` · `POST /leads/:id/recover`, `/leads/bulk-delete`, `/leads/bulk-delete-selection`, `/leads/bulk-status`, `/leads/bulk-recover`, `/leads/recover-import`, `/leads/mark-replied` |
| Inbox | `GET /unibox`, `/unibox/status`, `/unibox/notifications`, `/unibox/events`, `/unibox/threads/:id` · `POST /unibox/threads/:id/mark-read`, `…/needs-reply`, `/unibox/sync`, `/unibox/load-more`, `/unibox/send` |
| Analytics | `GET /analytics/summary`, `/daily`, `/leads`, `/campaigns` · `GET /campaigns/:id/analytics/steps`, `/campaigns/:id/sent[/page]` |
| Notifications | `GET /notifications`, `/notifications/unread-count` · `PATCH /notifications/:id/read` · `DELETE /notifications/:id` · `POST /notifications/read-all`, `/notifications/bulk-delete` · `GET·PUT /notifications/config` |
| Health | `GET /health[?refresh=true]` · `POST /health/queue-mode` |
| Settings | `/settings/test-mode`, `/time-offset`, `/scheduling-strategy`, `/pre-send-hook`, `/queue-engine[/audit]`, `/unibox`, `/ai[/:featureId[/verify]]`, `/email-verification[/test]`, `/webhooks[/:id[/test, /test-event]]`, `/known-ips[/heartbeat, /:id]`, `/api-keys[/scopes, /:id]`, `/mcp-setup`, `/about`, `/server-info`, `/backup/…` |

A CSV goes as the raw body (`text/csv`), 25 MB at most (413 above). `POST /leads` is 405: leads are added to a campaign.

**Limits, per admin:** reads 600 a minute, writes 120, polling 240 (only failed requests count for these three); probes 30 per
10 minutes; sends 60 a minute; uploads 60 an hour; backups 20 per 10 minutes, restore previews 30 an hour. Per address: tracking 600 a minute,
unsubscribe 60.

## 8. The admin panel

**Tabs:** Analytics · Campaigns · Leads · Inbox · Schedule · Notifications · Settings · Health. Every page is under
`/mailcrm`; an open tab, section or thread is in the address (`?tab=`, `?section=`, `?thread=`), so it survives a reload.

| Page | What is on it |
|---|---|
| Analytics `/mailcrm` | Range presets and custom dates, campaign picker, three figures (emails sent, reply rate, click rate), the daily chart with its table, the campaign table |
| Campaigns | Search, sort, 25 a page, drag to set the priority, Start / Pause / Resume, Duplicate, Delete |
| New campaign | Name, mailboxes, days, window, time zone (the company's by default), Plan batches automatically, options |
| A campaign | Analytics · Sequences · Leads · Batches · Queue · Settings |
| Leads | All, or Bounced & invalid; pills, search, bulk actions, export, recovery CSV |
| A lead | One card per campaign, custom fields, every interaction |
| Inbox | List and conversation side by side, reply with the last email quoted, No reply needed |
| Schedule | What went out and what is planned, by day; Recalculate all; Validate queue |
| Notifications | All / Unread, one pill per type |
| Settings | Mailbox · General · Setup · Integrating |
| Health | The five checks |
| Deliverability tips | From the Help menu |

**Design**
- Colors, sizes and fonts come from `src/app/globals.css`. `mailcrm.css` maps the old names to them and adds only what the
  site lacks: plum for personalized steps, A/B versions and a batch that is being sent, and the chart's four colors.
- Everything is under `.mc-root`, so MailCRM's styles never reach another page.
- **The chart's colors** (`shared/chart-theme.ts`) were checked for color blindness and contrast. Don't swap one by eye.
- **On a phone** (below 800px) every button, field and tab is at least 40px high and inputs are 16px, so iOS doesn't zoom. Wide tables scroll
  inside their own box; the page never scrolls sideways. `e2e/mailcrm.spec.ts` checks every page at 360px and 1280px.
- Status is never shown by color alone.
- Email bodies are shown in a sandboxed frame without scripts. The Inbox removes MailCRM's own pixel and links first, so
  reading a thread is never counted as an open.
- Texts are in `shared/en.json`. The site is English only, so there is no language switch.

## 9. Security summary

- One login check in front of every panel route (§3), limits on every route, and each site's proxy refuses writes from other sites.
- Mail passwords only in env; other secrets encrypted; API keys stored as a keyed hash.
- Addresses an admin types in (hook, webhooks, backup webhook) go through `lib/safe-fetch.ts`: private addresses are refused on
  every request, redirects aren't followed.
- TLS certificates are always checked. Plain SMTP only with `MAILCRM_SMTP_ALLOW_PLAIN`, for tests.
- Unsubscribe and tracking tokens are random and never logged.

## 10. Environment

All in `backend/.env`, all explained in `backend/.env.example`. The two sites need nothing new.

| Variable | Default | |
|---|---|---|
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | the project's | The email login MailCRM sends through (§4). Blank: MailCRM works, nothing can be sent. |
| `MAILCRM_MAILBOXES` | blank | Other mailboxes in its place, with their app passwords (§4.1). |
| `MAILCRM_TEST_TO` | blank | Every email goes to this address instead (§4.4). |
| `MAILCRM_COMPANY_ID` | blank | Only needed once the database holds more than one company. |
| `MAILCRM_SMTP_HOST` / `_PORT` | blank = the project's | The server for `MAILCRM_MAILBOXES` only (§4.1) |
| `MAILCRM_IMAP_HOST` / `_PORT` | `imap.gmail.com` / 993 | Host set but blank = send only |
| `MAILCRM_PUBLIC_BASE_URL` | blank = `USER_URL` | §5E.3 |
| `GROQ_API_KEY`, `GROQ_MODEL`, `GEMINI_API_KEY`, `GEMINI_MODEL` | blank keys | AI reply labels (§5D.1) |
| `MAILCRM_MAILTESTER_API_KEY` | blank | Email verification (§5D.2) |
| `MAILCRM_TRUSTED_PROXIES` | blank | §5E.4 |
| `MAILCRM_MODE` | `production` | `development` allows webhooks to this computer and the time offset |
| `MAILCRM_SMTP_ALLOW_PLAIN`, `MAILCRM_MAILTESTER_URL` | off | Tests only |

**Two running copies with the same login both read its inbox**, each into its own database. With the project's login only the
server writes to leads (§4.4). Mailboxes in `MAILCRM_MAILBOXES` belong in one environment only: both copies would send.

## 11. Tests

| What | Command | |
|---|---|---|
| Unit and access | `npm test` in `backend` | With the rest of the API's tests |
| End to end, on real HTTP and SQL | `npm run smoke:mailcrm -- quick` in `backend` | Seconds. Without `quick`, everything: about 10 minutes, because sending waits on real minutes. |
| In the browser | `npm run e2e -- mailcrm` in `admin-panel` | Build the panel first |
| The n8n node | `npm ci --ignore-scripts && npm test` in `n8n-nodes-mailcrm` | Only after changing it |

No test uses a real mailbox or key. The smoke scripts make their own databases (`gg_smoke_*_test`) on the server of
`TEST_DATABASE_URL`, start their own API and mail server on this computer, and delete the databases again.

## 12. Where it came from

The files were carried over from TejoTime's MailCRM (commit `0bc20b0`) by script, not rewritten, and changed only where the two
projects differ: imports, the database pool, login, the company, encryption, files instead of a bucket, limits, the panel's
components and colors, and American spelling. The rules are the same ones, and the tests that pin them came along.

To carry over a later change, make the same edit here by hand: file names, function names and section numbers match.

## 13. What has to work

**Campaigns:** create, edit, duplicate, delete, order by priority; Start, Pause, Resume. Steps: standard and personalized, wait days,
rich text or plain, preview text, variables and custom fields, reply in the same thread, A/B variants, preview as a lead, test send.
**Leads:** one by one, pasted, or CSV (large ones in the background), always reviewed first; repeats and bad addresses reported; edit in
place; pause one lead; bulk remove; export. **Batches:** automatic and manual, Send now, reschedule the rest. **Sending:** limits, gaps,
window, warm-up, stop on reply, threads, unsubscribe, bounces, no email twice. **Inbox:** sync, reply, needs reply, live updates.
**Analytics, notifications, health, schedule and queue audit.** **API:** keys and scopes, MCP, n8n, webhooks, backups and restore, AI labels,
verification, known IPs, test mode.

## 14. Known limits

- **One API process** (§5).
- **Replies are read every few minutes**, not at once, and only from INBOX: mail Gmail files as spam is not seen.
- **Unique opens are per address and day:** one person on two devices counts twice, an office behind one address once.
- **Your own opens don't count** on the network you use the panel from.
- **Webhooks must use https.**
- **Backups with MailCRM's own tool** can be made by an API key, but only restored by an admin calling the API while logged in: there is no
  screen for it.
- **AI labels and verification** have only been tried against stand-ins. Run their test route once after setting a key.
