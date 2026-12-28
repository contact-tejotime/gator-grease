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
| `npm run e2e` | `admin-panel`, `frontend-user` | The pages in Chrome at 360px and 1280px |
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

## MailCRM

Cold email for the office: admin panel, Marketing → MailCRM. How it works and why is in `docs/mailcrm.md`.

- **It sends through the email login above,** `SMTP_USER` with its Gmail app password, and reads the replies there. There is nothing else to set. While `SMTP_HOST` is empty, everything works except sending.
- **It writes to the real leads, from your own computer too.** To try things out, set `MAILCRM_TEST_TO` to your own address: every email then goes there instead.
- **That inbox is shared.** Every office admin sees its mail in MailCRM, and Gmail's limit of about 500 emails a day covers the invoices too. To keep them apart, put a separate Gmail address with its app password in `MAILCRM_MAILBOXES`, on the server only.
- **On Coolify,** run one copy of the backend. Opens, clicks, unsubscribes and API keys come in through the user site's public address.
- **In every email,** US law wants your postal address and a way to opt out that people can see. Put the address in the mailbox's signature, and `{{signature}}` and `{{unsubscribe_link}}` in the text.
