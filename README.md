# Gator Grease CRM

Management system for a grease trap cleaning company: office, technicians and customers.

| Folder | What it is | Port |
| --- | --- | --- |
| `backend` | REST API: Node.js, Express, PostgreSQL | 4000 |
| `admin-panel` | Site for admins: Next.js | 3000 |
| `frontend-user` | Site for technicians and customers: Next.js | 3001 |
| `docs` | Requirements and the design prototype | |
| `n8n-nodes-mailcrm` | MailCRM's node for n8n, a package of its own | |

The browser only talks to the two sites. Each site passes `/api` on to the backend.

## Run it on your computer

You need Node.js 22.18 or newer and PostgreSQL with two empty databases, `gator_grease` and `gator_grease_test`.

1. In each of the three folders, copy `.env.example` to `.env` and fill it in.
2. In each of the three folders, run `npm install`.
3. In `backend`, create the tables and add sample data:

   ```
   npm run db:migrate
   npm run db:seed
   ```

4. Run `npm run dev` in each of the three folders.

The sample logins all use the `SEED_PASSWORD` from `backend/.env`:

| Email | Role | Site |
| --- | --- | --- |
| mitul@example.com | Admin | both |
| drashya@example.com | Admin, drives Truck 2 | both |
| luis@example.com | Technician | http://localhost:3001 |
| maria@example.com | Customer | http://localhost:3001 |

These addresses receive nothing. To try out emails, set `SEED_EMAILS` to addresses you can read before you add the sample data. They then replace the ones above.

## Tests

| Command | Folder | What it checks |
| --- | --- | --- |
| `npm test` | `backend` | Every API route. Empties `gator_grease_test` first. |
| `npm run e2e` | `admin-panel`, `frontend-user` | The pages in Chrome at 360px and 1280px. In `frontend-user` the layout also at 820px |
| `npm run smoke:mailcrm -- quick` | `backend` | MailCRM over real HTTP, on databases of its own and a stand-in mail server. Without `-- quick` it checks everything and takes about 10 minutes. |
| `npm run lint`, `npm run typecheck` | all three | Code rules and types |

Before `npm run e2e`, run `npm run build` in both sites. Run one test command at a time: they share the test database.

## Change the database

Edit `backend/src/db/schema`, run `npm run db:generate`, check the new SQL file in `backend/drizzle`, then run `npm run db:migrate`. Never edit a migration that has already run on a server.

## Deploy on Coolify

Create a PostgreSQL database, then one application per folder. For each application, set the base directory to the folder and the build pack to Dockerfile. Each image has its own health check at `/healthz`.

**Backend**

- Set every variable from `backend/.env.example` except `TEST_DATABASE_URL`, `SEED_PASSWORD` and `SEED_EMAILS`.
- `NODE_ENV` is `production`. `ADMIN_URL` and `USER_URL` are the public https addresses of the two sites.
- Create a new `APP_SECRET`. Do not reuse the one from your computer.
- If it runs from a Compose file, name each variable under `environment` there too, like `STRIPE_SECRET_KEY: ${STRIPE_SECRET_KEY}`.
- Add a persistent volume at `/data/uploads` and set `UPLOAD_DIR` to that path.
- It needs no public address. The two sites reach it over the internal network.
- Migrations run on every start, before the API opens.

**Admin panel and user site**

- Set `BACKEND_URL` to the internal address of the backend, for example `http://<container name>:4000`.
- The port is 3000 in both.
- Use https. Logins do not work over plain http in production.

**First admin**

The database starts empty. In the terminal of the backend container, run:

```
node dist/scripts/owner-link.js --email you@example.com --name "Your Name" --company "Gator Grease"
```

It prints a link to choose a password. If an admin is ever locked out, run it again with only `--email`.

**Backups**

Back up the database and the uploads volume. Signed manifests live in the volume and must be kept for at least a year.

## Email and text messages

Both are off until their keys are set in the backend: `SMTP_HOST` and `MAIL_FROM` for email, the three `TWILIO_` values for texts. While they are off, nothing is sent, no error shows, and staff copy the link from the page instead.

## Online payments

Customers pay on the invoice link, by card or from a US bank account. They pay on Stripe's own page, so no card or bank number reaches this system. The technician can show the same page as a QR code, a customer can save a card for later visits, and the office gives money back on the invoice.

It is off until `STRIPE_SECRET_KEY` is set in the backend, and everything else works without it. Settings → Company says how it stands: Off, Test mode, On, or Not working when Stripe refuses the key.

| Setting in the backend | Where it comes from |
| --- | --- |
| `STRIPE_SECRET_KEY` | [API keys](https://dashboard.stripe.com/apikeys) at Stripe. A test key moves no real money. A live key works only with `NODE_ENV=production`. |
| `STRIPE_WEBHOOK_SECRET` | The signing secret of the webhook below. The backend does not start in production without it. |

**The webhook**

Stripe tells the backend about every payment through a webhook. At Stripe, open [Webhooks](https://dashboard.stripe.com/webhooks), choose "Create an event destination", then "Your account", and set:

- Payload format: **Snapshot**, not Thin. API version: `2026-12-16.endive`.
- Endpoint URL: `https://<user site>/api/v1/public/stripe/webhook`. The user site passes it on, because the backend has no public address.
- Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `payment_intent.succeeded`, `payment_intent.payment_failed`, `refund.created`, `refund.updated`, `refund.failed`, `charge.dispute.created`, `charge.dispute.closed`.

Then copy its signing secret, which starts with `whsec_`, to `STRIPE_WEBHOOK_SECRET`.

Payments still arrive when a message gets lost: the backend also asks Stripe when the customer comes back to the invoice, and by itself with growing pauses, from 10 minutes up to 6 hours. So on your computer the webhook is not needed. Only disputes, and refunds made on Stripe's site, come by message alone.

**Try it with test money**

Use a test key, any date in the future and any 3 digits.

| Card | What happens |
| --- | --- |
| 4242 4242 4242 4242 | Paid |
| 4000 0000 0000 0002 | Declined on Stripe's page. The customer gets an email a few minutes later |
| 4000 0027 6000 3184 | Asks for a confirmation, then pays and can be saved. The next visit cannot be charged |
| 4000 0000 0000 0259 | Paid, then the customer's bank asks for the money back |

For a bank payment, choose "US bank account", then Stripe's test bank and one of its accounts.

**From test money to real money**

The code stays the same. Only the two settings change.

1. In the client's Stripe account, finish the business details and the bank account for payouts. Under [Payment methods](https://dashboard.stripe.com/settings/payment_methods), switch on cards and ACH Direct Debit.
2. Create a live key with custom permissions: Write for Checkout Sessions, Customers, PaymentIntents, Payment Methods and Charges, which covers refunds. None for everything else.
3. Create the webhook in the same account, in live mode.
4. Take the sample data out, enter the real company details in Settings, and switch on backups.
5. Wait until no payment is on its way with the old key. What arrives there later is not recorded here.
6. Put both values in the backend and deploy it. Settings → Company must say On.
7. Pay one small real invoice and give the money back.

Saved cards belong to one Stripe account: customers save them again after a change. Payments made with the old account are refunded on Stripe's site.

**Good to know**

- A bank payment takes up to 4 business days. Until then the invoice says "Payment on its way" and the service report stays held.
- When a payment fails, the customer gets an email with the link to pay again: a card, Apple Pay or Google Pay, a bank payment and a saved card. For a card that is declined on Stripe's page it goes out 3 minutes later, once per pay page, and only if nothing was paid by then. Without the webhook, as on your computer, it takes 10 minutes or more. While the technician is still taking the payment on site, no such email goes out.
- After a refund nothing is owed. When the customer's bank takes the money back, the invoice is due again.
- What needs a person, such as a dispute or money that came in twice, waits under "Needs you today" on the dashboard and goes to every admin by email.
- The customer gets the receipt from this system. Switch off Stripe's own receipts in its [email settings](https://dashboard.stripe.com/settings/emails).

## MailCRM

Cold email for the office: admin panel, Marketing → MailCRM. How it works and why is in `docs/mailcrm.md`.

- **It sends through the email login above,** `SMTP_USER` with its Gmail app password, and reads the replies there. There is nothing else to set. While `SMTP_HOST` is empty, everything works except sending.
- **It writes to the real leads, from your own computer too.** To try things out, set `MAILCRM_TEST_TO` to your own address: every email then goes there instead.
- **That inbox is shared.** Every office admin sees its mail in MailCRM, and Gmail's limit of about 500 emails a day covers the invoices too. To keep them apart, put a separate Gmail address with its app password in `MAILCRM_MAILBOXES`, on the server only.
- **On Coolify,** run one copy of the backend. Opens, clicks, unsubscribes and API keys come in through the user site's public address.
- **In every email,** US law wants your postal address and a way to opt out that people can see. Put the address in the mailbox's signature, and `{{signature}}` and `{{unsubscribe_link}}` in the text.
