-- MailCRM (docs/mailcrm.md): mailboxes, campaigns with multi-step sequences and A/B variants, leads,
-- the planned send queue, the Inbox (the code calls it "unibox"), open, click and unsubscribe
-- tracking, analytics, AI reply labels, verification, webhooks, notifications, backups and API keys.
--
-- Everything is prefixed mailcrm_. MailCRM reads and writes these tables with plain SQL through its
-- own thin layer (backend/src/modules/mailcrm/platform/db.ts), so they are not in the Drizzle schema.
--
-- It sends through Zoho Mail only. Every mailbox comes from env (MAILCRM_MAILBOXES) and its password
-- stays there: no mailbox password is stored. The secrets that are stored (webhooks, the pre-send
-- hook, backups) are encrypted with APP_SECRET (the *_sealed columns).
--
-- No triggers: every write sets updated_at itself. Text with checks rather than enums. Nothing that
-- existed before is touched, and running it twice does no harm.
--
-- The sections marked 0053 to 0064 are the original project's migrations, joined in order. Comments
-- in the code name them ("0060" is the batches section).

-- ===== 0053: every table =====

-- ---- Settings (key → JSON) -----------------------------------------------------------------------

create table if not exists mailcrm_setting (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

-- ---- Mailboxes ------------------------------------------------------------------------------------

create table if not exists mailcrm_mailbox (
  id                       uuid primary key default gen_random_uuid(),
  email                    text not null,
  display_name             text not null default '',
  signature                text not null default '',
  -- Was in MAILCRM_MAILBOXES, isn't any more: kept for its history, never sends.
  detached                 boolean not null default false,
  paused                   boolean not null default false,
  max_per_day              integer not null default 50,
  wait_minutes             integer not null default 5,
  jitter_seconds           integer not null default 180,
  ramp_up_enabled          boolean not null default false,
  ramp_up_start            integer not null default 1,
  ramp_up_step             integer not null default 1,
  ramp_up_period_days      integer not null default 42,
  ramp_up_started_at       timestamptz,
  ramp_up_paused_at        timestamptz,
  tracking_domain          text,
  beacon_base_url          text,
  beacon_setup_token_sealed text,
  beacon_webhook_secret_sealed text,
  beacon_connected         boolean not null default false,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create unique index if not exists uq_mailcrm_mailbox_email on mailcrm_mailbox (lower(email));
alter table mailcrm_mailbox drop constraint if exists ck_mailcrm_mailbox_limits;
alter table mailcrm_mailbox add constraint ck_mailcrm_mailbox_limits check (
  max_per_day between 1 and 1000 and wait_minutes between 1 and 120 and jitter_seconds between 0 and 600
  and ramp_up_start >= 1 and ramp_up_step between 1 and 100 and ramp_up_period_days between 1 and 3650
);

-- Send and test health for every mailbox.
create table if not exists mailcrm_mailbox_health (
  mailbox_id           uuid primary key references mailcrm_mailbox(id) on delete cascade,
  last_test_ok         boolean,
  last_test_at         timestamptz,
  last_test_error      text,
  last_diagnostic      jsonb,
  last_send_error      text,
  last_send_error_at   timestamptz,
  last_send_at         timestamptz,
  consecutive_failures integer not null default 0,
  updated_at           timestamptz not null default now()
);

-- One row per mailbox and folder: the IMAP UID cursor.
create table if not exists mailcrm_sync_state (
  mailbox_id                    uuid not null references mailcrm_mailbox(id) on delete cascade,
  folder                        text not null,
  uidvalidity                   bigint,
  last_uid                      bigint,
  oldest_internal_date          timestamptz,
  initial_sync_done             boolean not null default false,
  initial_list_sync_in_progress boolean not null default false,
  last_sync_at                  timestamptz,
  last_error                    text,
  last_error_at                 timestamptz,
  updated_at                    timestamptz not null default now(),
  primary key (mailbox_id, folder)
);

-- ---- Leads ----------------------------------------------------------------------------------------

create table if not exists mailcrm_lead (
  id                  uuid primary key default gen_random_uuid(),
  email               text not null,
  name                text not null default '',
  custom_data         jsonb not null default '{}',
  legacy_status       text not null default 'active',
  verification_status text,
  verification_raw    jsonb,
  pre_send_decision   text,
  pre_send_check      jsonb,
  mx_provider         text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

-- Unique ignoring case (Quickly matched case-sensitively and could create duplicates).
create unique index if not exists uq_mailcrm_lead_email on mailcrm_lead (lower(email));

alter table mailcrm_lead drop constraint if exists ck_mailcrm_lead_verification;
alter table mailcrm_lead add constraint ck_mailcrm_lead_verification check (
  verification_status is null
  or verification_status in ('pending', 'valid', 'invalid', 'catch_all', 'unknown', 'risky')
);

-- ---- Campaigns, steps, variants ----------------------------------------------------------------------

create table if not exists mailcrm_campaign (
  id                        uuid primary key default gen_random_uuid(),
  public_id                 text not null default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),
  name                      text not null,
  paused                    boolean not null default false,
  priority                  integer not null default 0,
  sending_days              integer[] not null default '{0,1,2,3,4}',
  sending_hours_start       text not null default '09:00',
  sending_hours_end         text not null default '17:00',
  timezone                  text,
  stop_on_reply             boolean not null default true,
  track_opens               boolean not null default false,
  track_clicks              boolean not null default false,
  add_unsubscribe_header    boolean not null default true,
  add_one_click_unsubscribe boolean not null default true,
  send_first_as_text        boolean not null default false,
  send_all_as_text          boolean not null default false,
  custom_sequence_mode      text not null default 'wait_for_all',
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);

create unique index if not exists uq_mailcrm_campaign_public_id on mailcrm_campaign (public_id);

alter table mailcrm_campaign drop constraint if exists ck_mailcrm_campaign_mode;
alter table mailcrm_campaign add constraint ck_mailcrm_campaign_mode
  check (custom_sequence_mode in ('wait_for_all', 'asap'));
-- An empty list was "Mon–Fri" to Quickly's planner but "never" to its sender, so slots stuck.
alter table mailcrm_campaign drop constraint if exists ck_mailcrm_campaign_days;
alter table mailcrm_campaign add constraint ck_mailcrm_campaign_days
  check (cardinality(sending_days) >= 1 and sending_days <@ array[0,1,2,3,4,5,6]);
alter table mailcrm_campaign drop constraint if exists ck_mailcrm_campaign_hours;
alter table mailcrm_campaign add constraint ck_mailcrm_campaign_hours
  check (sending_hours_start ~ '^\d{2}:\d{2}$' and sending_hours_end ~ '^\d{2}:\d{2}$');

create table if not exists mailcrm_campaign_mailbox (
  campaign_id uuid not null references mailcrm_campaign(id) on delete cascade,
  mailbox_id  uuid not null references mailcrm_mailbox(id) on delete cascade,
  position    integer not null default 0,
  primary key (campaign_id, mailbox_id)
);

create index if not exists idx_mailcrm_campaign_mailbox_mailbox on mailcrm_campaign_mailbox (mailbox_id);

create table if not exists mailcrm_step (
  id               uuid primary key default gen_random_uuid(),
  campaign_id      uuid not null references mailcrm_campaign(id) on delete cascade,
  position         integer not null,
  subject          text,
  body             text not null default '',
  is_html          boolean,
  preview_text     text,
  wait_days        integer not null default 0,
  sequence_type    text not null default 'standard',
  fallback_subject text,
  fallback_body    text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Deferred: deleting a step renumbers the ones after it in one statement.
alter table mailcrm_step drop constraint if exists uq_mailcrm_step_position;
alter table mailcrm_step add constraint uq_mailcrm_step_position
  unique (campaign_id, position) deferrable initially deferred;
alter table mailcrm_step drop constraint if exists ck_mailcrm_step_type;
alter table mailcrm_step add constraint ck_mailcrm_step_type
  check (sequence_type in ('standard', 'personalized') and wait_days >= 0 and position >= 0);

create table if not exists mailcrm_step_variant (
  id           uuid primary key default gen_random_uuid(),
  step_id      uuid not null references mailcrm_step(id) on delete cascade,
  label        text not null default '',
  subject      text,
  body         text not null,
  is_html      boolean,
  preview_text text,
  enabled      boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists idx_mailcrm_step_variant_step on mailcrm_step_variant (step_id);

-- ---- Enrollment ------------------------------------------------------------------------------------

create table if not exists mailcrm_campaign_lead (
  id                  uuid primary key default gen_random_uuid(),
  campaign_id         uuid not null references mailcrm_campaign(id) on delete cascade,
  lead_id             uuid not null references mailcrm_lead(id) on delete cascade,
  enrollment_status   text not null default 'active',
  interest_status     text,
  sending_paused      boolean not null default false,
  -- Set when pausing a MAILBOX paused this lead, so unpausing it only resumes those (Quickly
  -- resumed every paused lead of every campaign using the mailbox, manual pauses included).
  paused_by_mailbox_id uuid references mailcrm_mailbox(id) on delete set null,
  enrolled_at         timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create unique index if not exists uq_mailcrm_campaign_lead on mailcrm_campaign_lead (campaign_id, lead_id);
create index if not exists idx_mailcrm_campaign_lead_lead on mailcrm_campaign_lead (lead_id);

alter table mailcrm_campaign_lead drop constraint if exists ck_mailcrm_campaign_lead_status;
alter table mailcrm_campaign_lead add constraint ck_mailcrm_campaign_lead_status check (
  enrollment_status in ('active', 'contacted', 'completed', 'bounced', 'unsubscribed', 'wrong_person', 'needs_custom_email')
  and (interest_status is null or interest_status in ('interested', 'not_interested', 'out_of_office', 'auto_reply'))
);

-- Per-lead content for a personalized step.
create table if not exists mailcrm_custom_email (
  campaign_lead_id uuid not null references mailcrm_campaign_lead(id) on delete cascade,
  step_id          uuid not null references mailcrm_step(id) on delete cascade,
  subject          text,
  body             text,
  is_html          boolean,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  primary key (campaign_lead_id, step_id)
);

-- ---- Projected queue and send log --------------------------------------------------------------------

create table if not exists mailcrm_queue_slot (
  id               uuid primary key default gen_random_uuid(),
  campaign_lead_id uuid not null references mailcrm_campaign_lead(id) on delete cascade,
  campaign_id      uuid not null references mailcrm_campaign(id) on delete cascade,
  -- The step's POSITION (Quickly stored an index into a filtered list in ASAP mode, which could
  -- point at the wrong step).
  step_position    integer not null,
  mailbox_id       uuid not null references mailcrm_mailbox(id) on delete cascade,
  scheduled_date   date not null,
  position_in_day  integer not null default 1,
  scheduled_at     timestamptz not null,
  variant_id       uuid references mailcrm_step_variant(id) on delete set null,
  created_at       timestamptz not null default now()
);

create index if not exists idx_mailcrm_queue_slot_due on mailcrm_queue_slot (scheduled_at);
create index if not exists idx_mailcrm_queue_slot_mailbox on mailcrm_queue_slot (mailbox_id, scheduled_at);
create index if not exists idx_mailcrm_queue_slot_campaign on mailcrm_queue_slot (campaign_id, scheduled_at);
create index if not exists idx_mailcrm_queue_slot_cl on mailcrm_queue_slot (campaign_lead_id);

create table if not exists mailcrm_email_log (
  id               uuid primary key default gen_random_uuid(),
  campaign_id      uuid not null references mailcrm_campaign(id) on delete cascade,
  lead_id          uuid not null references mailcrm_lead(id) on delete cascade,
  mailbox_id       uuid references mailcrm_mailbox(id) on delete set null,
  step_id          uuid references mailcrm_step(id) on delete set null,
  step_position    integer not null,
  variant_id       uuid references mailcrm_step_variant(id) on delete set null,
  subject          text not null default '',
  -- The body as rendered, before preheader, tracking and quote.
  body             text not null default '',
  is_html          boolean not null default false,
  format_override  text,
  message_id       text not null default '',
  thread_id        text,
  open_token       text not null default substr(replace(gen_random_uuid()::text, '-', ''), 1, 16),
  opened           boolean not null default false,
  clicked          boolean not null default false,
  sent_at          timestamptz not null default now()
);

create unique index if not exists uq_mailcrm_email_log_open_token on mailcrm_email_log (open_token);
create index if not exists idx_mailcrm_email_log_campaign on mailcrm_email_log (campaign_id, sent_at);
create index if not exists idx_mailcrm_email_log_lead on mailcrm_email_log (lead_id, campaign_id, sent_at);
create index if not exists idx_mailcrm_email_log_mailbox on mailcrm_email_log (mailbox_id, sent_at);
create index if not exists idx_mailcrm_email_log_message on mailcrm_email_log (message_id) where message_id <> '';
create index if not exists idx_mailcrm_email_log_thread on mailcrm_email_log (thread_id) where thread_id is not null;

-- ---- Tracking ---------------------------------------------------------------------------------------

create table if not exists mailcrm_tracked_link (
  token        text primary key,
  email_log_id uuid not null references mailcrm_email_log(id) on delete cascade,
  original_url text not null,
  created_at   timestamptz not null default now()
);

create index if not exists idx_mailcrm_tracked_link_log on mailcrm_tracked_link (email_log_id);

create table if not exists mailcrm_email_open (
  id           bigserial primary key,
  email_log_id uuid not null references mailcrm_email_log(id) on delete cascade,
  ip_address   text,
  user_agent   text,
  opened_at    timestamptz not null default now()
);

create index if not exists idx_mailcrm_email_open_log on mailcrm_email_open (email_log_id, opened_at);
create index if not exists idx_mailcrm_email_open_at on mailcrm_email_open (opened_at);

create table if not exists mailcrm_email_click (
  id           bigserial primary key,
  email_log_id uuid not null references mailcrm_email_log(id) on delete cascade,
  link_token   text,
  original_url text not null,
  ip_address   text,
  user_agent   text,
  clicked_at   timestamptz not null default now()
);

create index if not exists idx_mailcrm_email_click_log on mailcrm_email_click (email_log_id, clicked_at);
create index if not exists idx_mailcrm_email_click_at on mailcrm_email_click (clicked_at);

create table if not exists mailcrm_unsub_token (
  token       text primary key,
  lead_id     uuid not null references mailcrm_lead(id) on delete cascade,
  campaign_id uuid not null references mailcrm_campaign(id) on delete cascade,
  created_at  timestamptz not null default now()
);

create unique index if not exists uq_mailcrm_unsub_token_pair on mailcrm_unsub_token (lead_id, campaign_id);

create table if not exists mailcrm_known_ip (
  id           uuid primary key default gen_random_uuid(),
  ip_address   text not null,
  permanent    boolean not null default true,
  expires_at   timestamptz,
  last_seen_at timestamptz not null default now(),
  created_at   timestamptz not null default now()
);

create unique index if not exists uq_mailcrm_known_ip on mailcrm_known_ip (ip_address);

-- Custom tracking hostnames being verified (Quickly kept these in memory for 24h).
create table if not exists mailcrm_tracking_domain_pending (
  domain     text primary key,
  expires_at timestamptz not null
);

-- ---- Unibox (mailbox mirror) ---------------------------------------------------------------------------

create table if not exists mailcrm_thread (
  id                 uuid primary key default gen_random_uuid(),
  mailbox_id         uuid not null references mailcrm_mailbox(id) on delete cascade,
  -- The thread's first Message-ID (References), or the message's own id when it starts one.
  thread_key         text not null,
  subject            text not null default '',
  lead_id            uuid references mailcrm_lead(id) on delete set null,
  is_lead_thread     boolean not null default false,
  unread_lead_reply  boolean not null default false,
  last_message_at    timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create unique index if not exists uq_mailcrm_thread_key on mailcrm_thread (mailbox_id, thread_key);
create index if not exists idx_mailcrm_thread_list on mailcrm_thread (last_message_at desc);
create index if not exists idx_mailcrm_thread_unread on mailcrm_thread (unread_lead_reply) where unread_lead_reply;

create table if not exists mailcrm_message (
  id                  uuid primary key default gen_random_uuid(),
  thread_id           uuid not null references mailcrm_thread(id) on delete cascade,
  mailbox_id          uuid not null references mailcrm_mailbox(id) on delete cascade,
  -- IMAP `{folder}:{uidvalidity}:{uid}`, or `local-{sha1}` for a send mirrored before the sync sees it.
  message_key         text not null,
  rfc_message_id      text,
  in_reply_to         text,
  references_header   text,
  direction           text not null,
  from_address        text not null default '',
  from_name           text not null default '',
  to_addresses        text[] not null default '{}',
  cc_addresses        text[] not null default '{}',
  subject             text not null default '',
  snippet             text not null default '',
  body_text           text,
  body_html           text,
  body_loaded         boolean not null default false,
  folder              text,
  labels              text[] not null default '{}',
  uid                 bigint,
  internal_date       timestamptz not null default now(),
  created_at          timestamptz not null default now()
);

create unique index if not exists uq_mailcrm_message_key on mailcrm_message (mailbox_id, message_key);
create index if not exists idx_mailcrm_message_thread on mailcrm_message (thread_id, internal_date);
create index if not exists idx_mailcrm_message_rfc on mailcrm_message (rfc_message_id) where rfc_message_id is not null;
create index if not exists idx_mailcrm_message_from on mailcrm_message (lower(from_address));

alter table mailcrm_message drop constraint if exists ck_mailcrm_message_direction;
alter table mailcrm_message add constraint ck_mailcrm_message_direction check (direction in ('inbound', 'outbound'));

create table if not exists mailcrm_attachment (
  id                     uuid primary key default gen_random_uuid(),
  message_id             uuid not null references mailcrm_message(id) on delete cascade,
  filename               text not null default '',
  content_type           text not null default 'application/octet-stream',
  size_bytes             integer not null default 0,
  -- The MIME part number, to fetch the attachment from IMAP on demand.
  part_id                text,
  created_at             timestamptz not null default now()
);

create index if not exists idx_mailcrm_attachment_message on mailcrm_attachment (message_id);

create table if not exists mailcrm_lead_reply (
  id          uuid primary key default gen_random_uuid(),
  lead_id     uuid not null references mailcrm_lead(id) on delete cascade,
  campaign_id uuid not null references mailcrm_campaign(id) on delete cascade,
  message_id  uuid references mailcrm_message(id) on delete set null,
  thread_id   text,
  ai_label    text,
  replied_at  timestamptz not null default now()
);

create unique index if not exists uq_mailcrm_lead_reply on mailcrm_lead_reply (lead_id, campaign_id);
create index if not exists idx_mailcrm_lead_reply_campaign on mailcrm_lead_reply (campaign_id, replied_at);

-- ---- Webhooks, notifications, API keys -------------------------------------------------------------

create table if not exists mailcrm_webhook (
  id            uuid primary key default gen_random_uuid(),
  url           text not null,
  secret_sealed text,
  -- Empty = every event.
  events        text[] not null default '{}',
  active        boolean not null default true,
  description   text not null default '',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists mailcrm_notification (
  id          uuid primary key default gen_random_uuid(),
  admin_id    uuid not null references users(id) on delete cascade,
  event       text not null,
  title       text not null,
  message     text not null default '',
  lead_id     uuid references mailcrm_lead(id) on delete cascade,
  campaign_id uuid references mailcrm_campaign(id) on delete cascade,
  mailbox_id  uuid references mailcrm_mailbox(id) on delete set null,
  data        jsonb not null default '{}',
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);

create index if not exists idx_mailcrm_notification_admin on mailcrm_notification (admin_id, created_at desc);
create index if not exists idx_mailcrm_notification_unread on mailcrm_notification (admin_id) where read_at is null;

create table if not exists mailcrm_notification_config (
  admin_id             uuid primary key references users(id) on delete cascade,
  enabled              boolean not null default false,
  notification_email   text not null default '',
  events               text[] not null default '{}',
  rate_limit_per_hour  integer not null default 10,
  sender_mailbox_id    uuid references mailcrm_mailbox(id) on delete set null,
  rate_window_start    timestamptz,
  sent_this_hour       integer not null default 0,
  updated_at           timestamptz not null default now()
);

alter table mailcrm_notification_config drop constraint if exists ck_mailcrm_notification_rate;
alter table mailcrm_notification_config add constraint ck_mailcrm_notification_rate
  check (rate_limit_per_hour between 1 and 100);

create table if not exists mailcrm_api_key (
  id           uuid primary key default gen_random_uuid(),
  admin_id     uuid not null references users(id) on delete cascade,
  name         text not null,
  key_hash     text not null,
  prefix       text not null,
  scopes       text[] not null default '{}',
  revoked      boolean not null default false,
  expires_at   timestamptz,
  last_used_at timestamptz,
  created_at   timestamptz not null default now()
);

create unique index if not exists uq_mailcrm_api_key_hash on mailcrm_api_key (key_hash);

-- ---- Durable jobs and queue audit --------------------------------------------------------------------

create table if not exists mailcrm_job (
  id              bigserial primary key,
  kind            text not null,
  dedupe_key      text,
  payload         jsonb not null default '{}',
  status          text not null default 'queued',
  attempts        integer not null default 0,
  max_attempts    integer not null default 3,
  run_at          timestamptz not null default now(),
  lease_until     timestamptz,
  rerun_requested boolean not null default false,
  last_error      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  finished_at     timestamptz
);

-- One live job per dedupe key; a finished one doesn't block the next.
create unique index if not exists uq_mailcrm_job_dedupe on mailcrm_job (dedupe_key)
  where dedupe_key is not null and status in ('queued', 'running');
create index if not exists idx_mailcrm_job_claim on mailcrm_job (status, run_at);

alter table mailcrm_job drop constraint if exists ck_mailcrm_job_status;
alter table mailcrm_job add constraint ck_mailcrm_job_status
  check (status in ('queued', 'running', 'completed', 'failed'));

create table if not exists mailcrm_queue_incident (
  id          uuid primary key default gen_random_uuid(),
  codes       text[] not null default '{}',
  severity    text not null default 'warning',
  summary     jsonb not null default '{}',
  status      text not null default 'open',
  detected_at timestamptz not null default now(),
  resolved_at timestamptz,
  updated_at  timestamptz not null default now()
);

create index if not exists idx_mailcrm_queue_incident_open on mailcrm_queue_incident (status, detected_at desc);

-- ===== 0055: background CSV files =====
--
-- A CSV uploaded for a background import is kept here while its `csv_import` job runs. It is in the
-- database and not on the disk, so the job can carry on from its last committed batch after a
-- restart. The job deletes its file when it finishes; one left behind is swept after 48 hours.

create table if not exists mailcrm_import_file (
  id          uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references mailcrm_campaign(id) on delete cascade,
  filename    text not null default '',
  size_bytes  integer not null,
  data        bytea not null,
  created_at  timestamptz not null default now()
);

create index if not exists idx_mailcrm_import_file_created on mailcrm_import_file (created_at);

-- ===== 0056: finding a lead's mail =====
--
-- A lead's timeline lists the mailbox mail that names its address in To or Cc as well as From. These
-- indexes keep that lookup (`to_addresses && $1`) off a full scan of mailcrm_message.

create index if not exists idx_mailcrm_message_to on mailcrm_message using gin (to_addresses);
create index if not exists idx_mailcrm_message_cc on mailcrm_message using gin (cc_addresses);

-- ===== 0057: unused =====
--
-- Columns of a tracking relay the original project built and removed (docs/mailcrm.md §5E.3). Nothing
-- reads them. They stay so the tables match the original's, and a backup of one restores into the other.

create sequence if not exists mailcrm_beacon_inbox_seq;

alter table mailcrm_mailbox
  add column if not exists beacon_inbox_id bigint not null default nextval('mailcrm_beacon_inbox_seq');

alter sequence mailcrm_beacon_inbox_seq owned by mailcrm_mailbox.beacon_inbox_id;

create unique index if not exists uq_mailcrm_mailbox_beacon_inbox on mailcrm_mailbox (beacon_inbox_id);

-- Hostnames being verified are looked up by expiry when the pending list is swept.
create index if not exists idx_mailcrm_tracking_domain_pending_expiry on mailcrm_tracking_domain_pending (expires_at);

-- ===== 0060: batches =====
--
-- Campaigns send in batches, each with its own date and time (docs/mailcrm.md §5A.7), so a long list
-- isn't planned all at once the moment its campaign starts.
--
--   mailcrm_campaign.batch_size     leads per batch, 500 by default, editable per campaign.
--   mailcrm_campaign_batch          one row per batch: its number, its time (scheduled_at; null =
--                                   Manual, it waits for "Send now"), and when it was released.
--   mailcrm_campaign_lead.batch_id  the lead's batch. Null = released.
--   mailcrm_campaign_lead.seq       the order leads were added in (a file's row order). enrolled_at
--                                   ties across a whole import and id is a random uuid, so there
--                                   was nothing to cut batches from. A plain sequence default, not
--                                   an identity column: backups reset `nextval(` columns after a
--                                   restore (backup.ts `serial`), and an identity has no default.
--
-- A batch's leads are planned (get queue slots) only once it is released: by its time, or by
-- "Send now". The planner's one lead query (queue/planner.ts schedulableIn) reads that, so nothing
-- else changes for the sender.
--
-- Every campaign that already has leads gets a Batch 1 holding all of them, already released
-- ('existing'). On a new database there are none.

alter table mailcrm_campaign add column if not exists batch_size integer not null default 500;
alter table mailcrm_campaign drop constraint if exists ck_mailcrm_campaign_batch_size;
alter table mailcrm_campaign add constraint ck_mailcrm_campaign_batch_size check (batch_size between 1 and 10000);

create table if not exists mailcrm_campaign_batch (
  id           uuid primary key default gen_random_uuid(),
  campaign_id  uuid not null references mailcrm_campaign(id) on delete cascade,
  batch_no     integer not null check (batch_no > 0),
  -- null = Manual: never released by the clock, only by "Send now".
  scheduled_at timestamptz,
  released_at  timestamptz,
  released_by  text check (released_by in ('time', 'manual', 'existing')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- Deferrable so renumbering after an empty batch is removed (2, 4 → 2, 3) is one statement:
  -- checked per row, shifting numbers down would collide with the row not yet moved.
  constraint uq_mailcrm_campaign_batch_no unique (campaign_id, batch_no) deferrable initially immediate
);

-- The release sweep's question each minute: which batches' time has come and aren't released yet.
create index if not exists idx_mailcrm_campaign_batch_due
  on mailcrm_campaign_batch (scheduled_at) where released_at is null and scheduled_at is not null;

alter table mailcrm_campaign_lead
  add column if not exists batch_id uuid references mailcrm_campaign_batch(id) on delete set null;
create index if not exists idx_mailcrm_campaign_lead_batch on mailcrm_campaign_lead (campaign_id, batch_id);

-- seq: added, filled in the order leads were enrolled, then given its sequence. Only on the first
-- run: a re-run must not renumber leads added since in a file's order.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = current_schema() and table_name = 'mailcrm_campaign_lead' and column_name = 'seq'
  ) then
    alter table mailcrm_campaign_lead add column seq bigint;
    update mailcrm_campaign_lead cl set seq = o.rn
      from (select id, row_number() over (order by enrolled_at, id) as rn from mailcrm_campaign_lead) o
     where o.id = cl.id;
    create sequence if not exists mailcrm_campaign_lead_seq_seq owned by mailcrm_campaign_lead.seq;
    perform setval('mailcrm_campaign_lead_seq_seq', coalesce((select max(seq) from mailcrm_campaign_lead), 0) + 1, false);
    alter table mailcrm_campaign_lead alter column seq set default nextval('mailcrm_campaign_lead_seq_seq');
    alter table mailcrm_campaign_lead alter column seq set not null;
  end if;
end $$;

create index if not exists idx_mailcrm_campaign_lead_seq on mailcrm_campaign_lead (campaign_id, seq);

-- Batch 1, released, for each campaign with leads and no batches yet; then its leads into it.
insert into mailcrm_campaign_batch (campaign_id, batch_no, scheduled_at, released_at, released_by)
select c.id, 1, null, now(), 'existing'
  from mailcrm_campaign c
 where exists (select 1 from mailcrm_campaign_lead cl where cl.campaign_id = c.id)
   and not exists (select 1 from mailcrm_campaign_batch b where b.campaign_id = c.id);

update mailcrm_campaign_lead cl
   set batch_id = b.id
  from mailcrm_campaign_batch b
 where b.campaign_id = cl.campaign_id and b.released_by = 'existing' and b.batch_no = 1
   and cl.batch_id is null;

-- ===== 0063: "Needs reply" in the Inbox (docs/mailcrm.md §5B.3) =====
--
-- Why: opening a lead's reply clears its unread dot (`unread_lead_reply`), so a reply someone read but
-- nobody answered sank among the read threads. `needs_reply` stays on until the reply is answered
-- from the Inbox or someone says no reply is needed.
--
-- Set by a lead's reply (unibox/inbound.ts, never a bounce report or other mail); cleared by a reply
-- sent from the Inbox (sendFromUnibox; a campaign's own sends don't count) and by "No reply needed"
-- (POST /unibox/threads/:id/needs-reply). A reply sent from Zoho's own webmail is not seen (only
-- INBOX is read), so that thread waits for "No reply needed".
alter table mailcrm_thread add column if not exists needs_reply boolean not null default false;

create index if not exists idx_mailcrm_thread_needs_reply on mailcrm_thread (last_message_at desc) where needs_reply;

-- Threads from before: a lead thread whose newest message from the lead's own address has no message
-- of ours after it. Only once, while nothing is flagged yet, so a re-run never undoes "No reply needed".
update mailcrm_thread t
   set needs_reply = true
 where t.is_lead_thread
   and not exists (select 1 from mailcrm_thread x where x.needs_reply)
   and exists (
     select 1
       from mailcrm_message m
       join mailcrm_lead l on l.id = t.lead_id
      where m.thread_id = t.id
        and m.direction = 'inbound'
        and lower(m.from_address) = lower(l.email)
        and not exists (
          select 1 from mailcrm_message o
           where o.thread_id = t.id and o.direction = 'outbound' and o.internal_date > m.internal_date
        )
   );

-- ===== 0064: automatic batches =====
--
-- On (the default), a campaign's batch size and its batches' times are worked out from the mailboxes'
-- daily limits and the number of emails per lead (docs/mailcrm.md §5A.8). Off, the typed batch size
-- and the edited times apply.

alter table mailcrm_campaign add column if not exists batch_auto boolean not null default true;
