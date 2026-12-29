# Developer handoff

Gator Grease CRM is a management system for a grease trap cleaning business:
quotes, bookings, the technician's visit and service report, truck loads,
disposal, the grease waste manifest, invoices, payment and the customer
portal. It has three portals, all in the browser: office, technician
(on a phone) and customer.

This project is the approved design turned into code. Read this page once
before you start wiring it to data.

MailCRM (Marketing in the office) came later and has its own handoff:
[mailcrm.md](mailcrm.md).

Contents

1. [What is done and what is not](#1-what-is-done-and-what-is-not)
2. [The flow in one page](#2-the-flow-in-one-page)
3. [Screens, routes and files](#3-screens-routes-and-files)
4. [Design tokens](#4-design-tokens)
5. [Components](#5-components)
6. [Styling conventions](#6-styling-conventions)
7. [Wiring a page to data](#7-wiring-a-page-to-data)
8. [What to wire, screen by screen](#8-what-to-wire-screen-by-screen)
9. [Data model](#9-data-model)
10. [Business rules](#10-business-rules)
11. [Who can open what](#11-who-can-open-what)
12. [Not designed yet](#12-not-designed-yet)

## 1. What is done and what is not

Done:

- All 29 screens as pages, at the routes they will keep. Six of them
  (Office 4a and 5a, Technician 1a, 2a and 4a, Customer B1) and changes on
  14 others come from what the client explained out loud in the recording.
  `requirements.md` lists them under “What the client said out loud”.
- Taking and adding photos works in the browser up to the upload: the
  camera opens, chosen photos show, and they can be retaken or deleted.
- The office layout (sidebar, top bar), the phone layout and the customer
  portal frame.
- Shared components, design tokens and one stylesheet.
- Every link between screens. Nothing leads to a dead end.
- A data model (`src/lib/types.ts`) and the business rules as tested
  functions (`src/lib/rules.ts`).

Not done:

- No database, API, login or roles.
- Pages hold the sample content from the design, written in the markup. Each
  page file says so in its first comment.
- Buttons that would save, send or delete something do nothing yet, or only
  move to the next screen. Section 8 lists every one.
- Photos are not sent anywhere. A new photo stays "Waiting to upload".
- Tabs, filters and view switches show one state. Section 8 lists them too.

The sample content tells one story, so the screens agree with each other.
Today is Wednesday 23 December 2026. Ocean Wok is the new customer with an
accepted quote (job 18). Palm Diner is the contract visit in progress
(job 17, Luis, Truck 1, 96 gallons). Bayside Grill has an unpaid invoice
(INV-0116), so its service report is held.

## 2. The flow in one page

| Step | Who        | Screen                              | What changes                                                               |
| ---- | ---------- | ----------------------------------- | -------------------------------------------------------------------------- |
| 1    | Office     | Office 3, New job and quote         | Job is created from a template and priced by trap size. Quote is sent.     |
| 2    | Customer   | Customer A and B                    | Customer types their name to accept. Job becomes a work order.             |
| 3    | Office     | Office 5, Dispatch board            | Job gets a time, a technician and a truck. Truck capacity is checked.      |
| 4    | Technician | Technician 1 and 2, Customer B1     | On my way: the customer gets a link that follows the truck. Start job.     |
| 5    | Technician | Technician 2a and 3, Service report | Before photos and damage already there, then 23 questions saved as drafts. |
| 6    | Technician | Technician 4, 4a and 5              | Both sign. Payment can be taken on site. Gallons go on the truck load.     |
| 7    | System     | Office 4, 4a and 12                 | Completing the job sends the invoice by itself, or charges a saved card.   |
| 8    | Customer   | Customer C and D                    | Customer pays. The service report is released to them.                     |
| 9    | Office     | Office 10, Truck loads and disposal | Truck is emptied. Disposal report closes the load.                         |
| 10   | Office     | Office 11, Manifest                 | Completed manifest goes to the restaurant and the county within 30 days.   |

A contract visit starts at step 3: the contract creates the job as a work
order, with no quote (Office 8). A flexible contract does not fix the date:
the visit shows as due 14 days ahead and the office books it with the other
visits of the same area.

A technician who cannot do a job says so on their phone (Technician 1a). The
job goes back to the office, which has two choices on Office 5a: reschedule
the appointment, or assign another technician.

Two rules shape the whole product:

- The service report reaches the customer only when the invoice is paid in
  full.
- The manifest is a legal document. It never waits for payment.

## 3. Screens, routes and files

Names on the left are the names on the design canvas. Files are under
`src/app/`.

| Design        | Screen                       | Route                                  | File                                           |
| ------------- | ---------------------------- | -------------------------------------- | ---------------------------------------------- |
| Office 1      | Dashboard                    | `/office`                              | `office/page.tsx`                              |
| Office 2      | Jobs list                    | `/office/jobs`                         | `office/jobs/page.tsx`                         |
| Office 3      | New job and quote            | `/office/jobs/new`                     | `office/jobs/new/page.tsx`                     |
| Office 4      | Job card                     | `/office/jobs/[jobId]`                 | `office/jobs/[jobId]/page.tsx`                 |
| Office 4a     | Job photos                   | `/office/jobs/[jobId]/photos`          | `office/jobs/[jobId]/photos/page.tsx`          |
| Office 5      | Dispatch board               | `/office/dispatch`                     | `office/dispatch/page.tsx`                     |
| Office 5a     | Job handed back              | `/office/dispatch/handed-back/[jobId]` | `office/dispatch/handed-back/[jobId]/page.tsx` |
| Office 6      | Customers list               | `/office/customers`                    | `office/customers/page.tsx`                    |
| Office 7      | Customer and locations       | `/office/customers/[customerId]`       | `office/customers/[customerId]/page.tsx`       |
| Office 8      | Contracts and recurring jobs | `/office/contracts`                    | `office/contracts/page.tsx`                    |
| Office 9      | Forms builder                | `/office/forms/[formId]`               | `office/forms/[formId]/page.tsx`               |
| Office 10     | Truck loads and disposal     | `/office/loads`                        | `office/loads/page.tsx`                        |
| Office 11     | Manifest and service report  | `/office/manifests/[manifestId]`       | `office/manifests/[manifestId]/page.tsx`       |
| Office 12     | Invoices and report release  | `/office/invoices`                     | `office/invoices/page.tsx`                     |
| Office 13     | Settings, staff and prices   | `/office/settings`                     | `office/settings/page.tsx`                     |
| Customer A    | Accept quote                 | `/quote/[jobId]`                       | `quote/[jobId]/page.tsx`                       |
| Customer B    | Quote accepted               | `/quote/[jobId]/accepted`              | `quote/[jobId]/accepted/page.tsx`              |
| Technician 1  | Today                        | `/tech`                                | `tech/page.tsx`                                |
| Technician 1a | Cannot do a job              | `/tech/jobs/[jobId]/hand-back`         | `tech/jobs/[jobId]/hand-back/page.tsx`         |
| Technician 2  | Job steps                    | `/tech/jobs/[jobId]`                   | `tech/jobs/[jobId]/page.tsx`                   |
| Technician 2a | Before photos                | `/tech/jobs/[jobId]/photos`            | `tech/jobs/[jobId]/photos/page.tsx`            |
| Technician 3  | Service report               | `/tech/jobs/[jobId]/report`            | `tech/jobs/[jobId]/report/page.tsx`            |
| Technician 4  | Sign and complete            | `/tech/jobs/[jobId]/sign`              | `tech/jobs/[jobId]/sign/page.tsx`              |
| Technician 4a | Payment on site              | `/tech/jobs/[jobId]/pay`               | `tech/jobs/[jobId]/pay/page.tsx`               |
| Technician 5  | Job complete                 | `/tech/jobs/[jobId]/done`              | `tech/jobs/[jobId]/done/page.tsx`              |
| Customer B1   | Technician on the way        | `/track/[jobId]`                       | `track/[jobId]/page.tsx`                       |
| Customer C    | Pay invoice                  | `/pay/[invoiceId]`                     | `pay/[invoiceId]/page.tsx`                     |
| Customer D    | Paid, report released        | `/pay/[invoiceId]/paid`                | `pay/[invoiceId]/paid/page.tsx`                |
| Customer E    | Portal                       | `/portal`                              | `portal/page.tsx`                              |

Also in the project, not on the canvas:

- `/` lists the 29 screens. It stands in for the login page.
- `/office/forms` redirects to the one form that was designed. The redirect
  is in `next.config.ts`. Remove it when the list of forms is built.
- `not-found.tsx` is shown for any record other than the samples.

All URLs are built by `routes` in `src/lib/routes.ts`. Pages never write a
path by hand, so a route can move in one place.

Each detail page exists for one sample record. The ids are in `SAMPLE` in the
same file: job `17`, quote job `18`, the job handed back `20` (on the
technician's phone and in the office), customer
`coastal-kitchens`, form `grease-trap-service-report`, manifest `M-1024`,
invoice `INV-0116`. In the
lists, every row opens that one sample record. Point each row at its own id
when the lists read data.

## 4. Design tokens

All tokens are CSS custom properties in `:root` at the top of
`src/app/globals.css`. Use the tokens, not the raw values.

Color

| Token                    | Value     | Used for                                |
| ------------------------ | --------- | --------------------------------------- |
| `--color-brand`          | `#17694a` | Primary buttons, links, progress        |
| `--color-brand-hover`    | `#125a3f` | Primary button on hover                 |
| `--color-brand-dark`     | `#0e2a20` | Sidebar, phone header, next-step banner |
| `--color-brand-mid`      | `#1c4a38` | Active sidebar item, dark avatar        |
| `--color-accent`         | `#3ecf8e` | Logo, button on a dark surface          |
| `--color-bg`             | `#f3f5f2` | Page background                         |
| `--color-surface`        | `#ffffff` | Cards, top bar                          |
| `--color-surface-subtle` | `#f7f9f7` | Table head, search box                  |
| `--color-ink`            | `#14201b` | Text                                    |
| `--color-ink-muted`      | `#56635c` | Secondary text                          |
| `--color-border`         | `#dde3de` | Cards, top bar                          |
| `--color-border-control` | `#c5cec6` | Buttons, fields, chips                  |
| `--color-danger`         | `#b42318` | Notification count                      |

Status tones. Each has a background and a text color (`--tone-green-bg`,
`--tone-green-fg` and so on). Pills, avatars and bookings share them.

| Tone    | Meaning                              | Background | Text      |
| ------- | ------------------------------------ | ---------- | --------- |
| green   | Done or healthy                      | `#d9efe2`  | `#14532d` |
| blue    | Happening now                        | `#dbe7fb`  | `#1e3a8a` |
| amber   | Needs attention, or held             | `#fde9c8`  | `#7c3a06` |
| red     | Overdue or failed                    | `#fbdcdc`  | `#8a1c1c` |
| neutral | Not started, or not a customer visit | `#e8ebe8`  | `#3a4540` |

Status is never shown by color alone. Every pill carries its words.

Type

- `--font-sans`: Inter, for everything.
- `--font-display`: Space Grotesk, for headings, the brand and big numbers.
- Sizes: `--text-xs` 11px (labels), `--text-sm` 12px (sublines),
  `--text-base` 13.5px (office body), `--text-md` 15px (phone body, h2),
  `--text-lg` 16px, `--text-xl` 20px, `--text-2xl` 22px, `--text-3xl` 24px
  (h1, big numbers).

Shape and size

- Radius: `--radius-sm` 8px, `--radius-md` 9px (buttons), `--radius-lg` 12px
  (cards), `--radius-pill`.
- `--control-height` 40px for office controls, `--touch-height` 46px for
  controls on phone screens.
- Office content is drawn at 1280px wide. Phone screens are drawn at
  390 by 844 and are capped at 430px wide.

## 5. Components

`src/components/ui` (import from `@/components/ui`)

| Component                      | Props                                                                                 | Notes                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `Button`                       | `href`, `variant` primary, secondary or quiet, `block`, `onClick`, `disabled`, `type` | A link when `href` is set, otherwise a `<button>`. One primary per view. |
| `TextButton`                   | `onClick`, `disabled`                                                                 | Looks like a link, triggers an action.                                   |
| `Pill`                         | `tone`                                                                                | Status label with a dot.                                                 |
| `Avatar`                       | `tone` green, blue, amber or dark                                                     | Two initials. Dark is the signed-in user.                                |
| `ProgressBar`                  | `value` 0 to 100, `label`                                                             | Pass `label` only when no text beside it says the same.                  |
| `CheckRow`                     | `checked`, `radio`, `selected`, `current`, `href`, `interactive`, `onClick`           | Checklist item, choice, switch row or tappable step.                     |
| `Tabs`, `Tab`                  | `label`; `href`, `active`, `count`, `onClick`                                         | Tab with an optional count bubble.                                       |
| `Segmented`, `SegmentedOption` | `label`, `block`; `href`, `active`, `onClick`                                         | Joined options where one is active.                                      |
| `Chip`                         | `href`, `onClick`                                                                     | Filter above a list.                                                     |
| `Step`                         | `state` done, current or todo                                                         | One step of the progress strip on the job card and the manifest.         |
| `TimelineItem`                 |                                                                                       | Diary entry, or one line of "What happens next".                         |
| `PictureSlot`                  | `label`, `width`, `ratio`                                                             | Grey placeholder for a photo or logo. Fills its space without `width`.   |
| `Grid`                         | `min`, `columns`, `gap`, `align`                                                      | Equal columns that drop to one on a phone.                               |
| `Icon`                         | `name`                                                                                | 17 stroke icons. Decorative: the meaning goes in the text beside it.     |
| `PageSkeleton`                 |                                                                                       | Grey placeholder shown while a record page loads. Not designed.          |

`src/components/office`

- `Sidebar`: brand, grouped links, signed-in user. The links and their
  counts are in `nav.ts`. A link stays highlighted on the pages below it,
  and Truck loads also stays highlighted on a manifest.
- `TopBar`: search, New job, notifications, signed-in user.
- `DispatchBoard`: `Board`, `BoardHours`, `BoardLane`, `BoardLaneHeader`,
  `BookingBlock`. A booking is placed with `start="13:30"` and `minutes`.
  The hours shown and the slot length are in `BOARD` at the top of the file.

`src/components/mobile`

- `MobileShell`: frame for the technician, account and customer link pages.
  Inside it a page has `mobile__header`, `mobile__body` and
  `mobile__footer`. The footer sticks to the bottom and holds the one main
  action. From 720px the header fills the screen and the content is a
  centered column: 720px, 1180px with `mobile__body--wide`, or 440px with
  `mobile__body--slim`. From 1100px the footer follows the content.
- `.columns`, `.columns__main`, `.columns__side` and `.job-list` in
  `globals.css` put a page in two columns from 720px (`.columns--pc`: from
  1100px). On a phone they change nothing.
- `MobileSkeleton`: placeholder shown while a phone page loads its record.

`src/components/photos` (these run in the browser, the rest of the project
renders on the server)

- `PhotoCapture`: a photo question on the technician's phone. Take photo
  opens the back camera (`capture="environment"`), From phone opens the
  picture library. Each photo is a tile with its upload state. Tapping a
  tile offers Retake and Delete. Below it is the question "Damage already
  there?" with a note that is required when the answer is yes.
- `PhotoDropZone`: "Add photos from the office" on the job card. Drop
  pictures or choose files, and pick the part of the report they belong to.
- `PhotoThumb`: the picture of a tile. Shows the file from the device, or
  the grey slot when there is no picture or the browser cannot show the
  file (HEIC outside Safari).
- `photoFiles.ts`: the accepted file types, the four stages, and the
  `PickedPhoto` type the two pickers hold before the server has the photo.

Each picker has a comment that says "Wire the upload here".

`src/components/customer`

- `RouteMap`: the map on the "technician on the way" link, drawn from the
  design. It shows one moment. Replace it with a live map.

## 6. Styling conventions

- One stylesheet, `src/app/globals.css`, in this order: tokens, base, layout
  helpers, components, office shell, dispatch board, phone screens, customer
  portal, utilities.
- Class names: `block`, `block__part`, `block--variant`, and `is-state` for
  state (`is-active`, `is-current`, `is-selected`, `is-unchecked`).
- Layout helpers: `row` (wraps, 10px gap), `spread` (two ends), `stack`
  (column), `grid`, `split` with `split__main` and `split__side` (two
  columns that stack when narrow), `person` (avatar with two lines).
- Cards: `card`, `card--flush` for a card with a header and rows,
  `card__header`, `card__body`, `card__footer`, `card--notice`,
  `card--success`, `card--link`.
- Lists and tables: `list-row`, `table` inside `table-scroll`, `num` for
  right-aligned numbers.
- Fields: a `<label className="label" htmlFor>` above an
  `<input className="field">`, `<select>` or `<textarea>`.
- A few inline styles remain: table column widths and flex hints that belong
  to one place.

## 7. Wiring a page to data

Every detail page follows the same pattern, so the change is the same each
time:

```tsx
type Props = PageProps<"/office/jobs/[jobId]">;

export function generateStaticParams() {
  return [{ jobId: SAMPLE.jobId }];
}

export default function JobPage({ params }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <JobContent params={params} />
    </Suspense>
  );
}

async function JobContent({ params }: Pick<Props, "params">) {
  const { jobId } = await params;
  // The design shows one job. Replace this check with a data fetch.
  if (jobId !== SAMPLE.jobId) notFound();
  ...
}
```

The page does not read the id itself. It hands `params` to a child inside
`<Suspense>`. That way the sidebar and top bar show at once, and Next.js can
prefetch one frame for every link to a job. Reading `params` at the top of
the page works, but Next.js reports it as a problem in development.

To wire a page, replace the check in the child with the read, for example
`const job = await getJob(jobId)` and `if (!job) notFound()`, then replace
the sample text in the markup with fields of `job`. `generateStaticParams`
builds the sample page ahead of time. Remove it, or return the ids worth
building ahead, once the data is real.

An unknown id shows the not-found page with status 200, because the frame
is sent before the record is looked up.

Things this Next.js version expects:

- `params` and `searchParams` are Promises. Await them.
- Cache Components is on (`next.config.ts`). A read of data is either cached
  with `"use cache"`, or it happens in a component wrapped in `<Suspense>`
  so the rest of the page shows at once. Almost everything in a CRM is per
  user and must be fresh, so expect `<Suspense>` with a skeleton far more
  often than `"use cache"`. See
  `node_modules/next/dist/docs/app/getting-started/caching.md` and
  `fetching-data.md`.
- Tabs, filters, the date on the board and the period on the dashboard
  belong in the URL as search parameters, so a view can be shared and the
  back button works.
- The sidebar highlight reads the URL in a client component
  (`SidebarNav.tsx`) inside `<Suspense>`. Keep that boundary.

Buttons: `Button`, `Tab`, `Chip` and `SegmentedOption` render a link when
they get `href` and a `<button type="button">` when they do not. An action
that is not wired yet is such a button with no `onClick`. To wire one, pass
`onClick`, or put the button in a `<form action={...}>` and give it
`type="submit"`.

Choices and switches (Quote or Work order, Email, Text, Card or Bank
transfer, the three rules in Settings, "Schedule each visit automatically",
"Answer is required") are drawn with `CheckRow` and only show a state.
`CheckRow` is a plain row unless it gets `href`, `interactive` or `onClick`.
Back each choice with a real radio button or checkbox when you wire it.

## 8. What to wire, screen by screen

"Saves" lists actions. Some of them already move to the next screen so the
flow can be clicked through. They are marked "moves on" and must save first.
"View" lists tabs, filters and switches that should change what is shown.

### Office 1. Dashboard

- Reads: the five totals (jobs today, unpaid invoices, revenue this month,
  gallons this month, recurring value), the list "Needs you today", trucks
  on the road with gallons on board, unpaid invoices, the week strip.
- View: period Today, This week, This month.
- Saves: Send reminder, Release reports (both move on to Invoices). The
  other buttons in the list open the screen where the work is done.
- "Needs you today" has six kinds of item: invoice overdue, manifests to
  send, jobs waiting for a time, load with a disposal difference, paid jobs
  with no report sent, contracts renewing.

### Office 2. Jobs list

- Reads: jobs with customer, status, booking, payment and report, and the
  count on each tab.
- View: tabs All, Quotes, To schedule, Scheduled, In progress, To invoice,
  Unpaid, Failed. Filters Date, Technician, County, Report. Previous and
  Next page. Save this view.
- Saves: Export.

### Office 3. New job and quote

- Fields: Customer, Contact, Mobile, Email, Service address, County, Traps,
  Access notes, Job template, Description. Job category: Standard, After
  hours, Emergency. How often: One time, Every month, Every 2 months, Every
  3 months. Send as: Quote or Work order. Send by: Email, Text.
- Traps: when the customer does not know the size, the office enters the
  crew's estimate and marks it as one (`Trap.capacityEstimated`).
- Works out: the cleaning price from the trap size (`priceForCapacity`), the
  extra charge of the job category (`categoryExtra`, $100.00 for after hours
  and emergency), the totals, the profit estimate (`estimateJobProfit`).
  Choosing a category must add or remove the "Extra" line.
- Saves: Send quote to customer (moves on to the customer's quote page),
  Skip quote and book (moves on to the board), Add discount. Add item from
  price list opens Settings today and should open a picker.
- A frequency other than One time also creates the contract.

### Office 4. Job card

- Reads: job, customer, location, site contact, booking, line items, the
  five things the job must produce (service report, truck load, manifest,
  invoice, report to customer), profit estimate, diary.
- The strip of steps is `JobStage`. The dark banner names the one next
  action for the office, and changes with the stage. During the visit it
  says the invoice goes to the customer by itself when the technician
  completes the job (`sendInvoiceOnCompletion`). With that rule off it
  must ask the office to send the invoice.
- View: tabs Overview, Billing, Diary, Documents. Photos opens Office 4a.
- Saves: Email, Text, More, Add a note, Check the draft invoice (moves on
  to Invoices), Reschedule and Cancel booking (move on to the board).
- The diary records the photos added and the damage noted, and the text
  with the tracking link.
- Profit is for admins only.

### Office 4a. Job photos

- Reads: the photos of the job in three groups (before cleaning, after
  cleaning, completed work area) with caption and time, and the damage note
  recorded before work started. The damage question is asked again with the
  after photos (`DamageNote.stage`): show that answer under "After
  cleaning" the same way.
- The header, the next step and the tabs repeat the job card. Move them
  into a layout for `/office/jobs/[jobId]` when both pages read the same
  job.
- Saves: photos dropped or chosen in "Add photos from the office", filed
  under one of the four stages. Wire the upload in `PhotoDropZone`. Download
  all photos.
- Rules shown on the screen: a photo keeps its time, place and the name of
  who took it. Photos are locked when the report is signed, so the office
  can add photos but not replace them. "Other" photos are kept on the job
  and not printed in the customer's report.

### Office 5. Dispatch board

- Reads: the day's bookings per technician, each truck's capacity and
  gallons on board, jobs waiting for a time, the capacity plan
  (`plannedLoad`), suggested times for the job being booked.
- View: Day, 3 days, Week, 2 weeks, Month, Map. Today, Previous, Next.
  Only Day is designed.
- Saves: Open slot (books the waiting job at that time), the two suggested
  times, Save booking, Send times to customer. A saved booking texts the
  technician the job (`notifyTechnicianOfBookings`).
- "11 recurring visits due" counts the flexible contract visits due in the
  next 14 days (`isVisitDue`). A job a technician handed back
  (Technician 1a) must show in "Needs you today" on the dashboard and under
  "To schedule" here, with the reason, and open Office 5a.
- The Tiki Hut job is an emergency, so its line shows the $100.00 extra
  (`categoryExtra`).
- The screen says "Drag a job to move it. Click it to change time, duration
  or technician, or to cancel." Neither is built or designed in detail.

### Office 5a. Job handed back

- Reads: the job (customer, address, booked time, estimated gallons), its
  `HandBack` (who, the reason, the note, when it was sent), the next times
  the same technician is free, every other technician with what they are
  doing at the booked time and when they are free, and the truck's planned
  load (`plannedLoad`).
- The client named the two choices: "we can reschedule appointment or
  assign another technician who can go and do it". The screen suggests the
  one that moves the fewest things.
- View: the two suggested times under option 1.
- Saves: Move to today 2:30 PM keeps technician and truck and changes the
  time. Give to Drashya at 2:30 PM changes technician and truck. Both move
  on to the board. Either one sets the booking back to `scheduled`, sends
  the customer the new time by text and email, texts the technician who now
  has the job, and writes the reason and the choice to the job diary.
- Before saving a change of technician, check that the other truck has room
  for the job's gallons.
- Pick another time and Open the board go to the board. Call Luis does
  nothing yet: make it a phone link.
- With real data this page opens from "Needs you today" on the dashboard
  and from "To schedule" on the board. In this project the only way in is
  Tell the office on Technician 1a, which jumps from the technician's phone
  to the office to show what happens next.
- Any admin may choose. Not decided: what happens when nobody answers
  before the booked time.

### Office 6. Customers list

- Reads: customers with locations, next service, contract value and
  balance, and the count on each tab.
- View: tabs All, On contract, Service overdue, Owes money, No contract.
  Filters County, Frequency, Sort. Previous and Next page.
- Saves: Import. New customer opens the sample customer today. The form for
  a new customer is not designed.

### Office 7. Customer and locations

- Reads: customer, billing contact, payment terms, unpaid invoices, contract
  value per year, portal logins, locations with traps, frequency, contract
  price, next cleaning and status, site details of one location (contact,
  access, trap position, photos), service history and documents.
- "Documents go to" is one address for the invoices, reports and manifests
  of every location (`documentRecipients`). "Automatic payment" shows
  whether the customer saved a card (`Customer.savedPaymentMethod`).
- View: tabs Overview, Locations, Documents. Jobs, Invoices, Contracts and
  Portal access open those screens and should arrive filtered to this
  customer.
- Saves: Add location. New job should arrive with this customer filled in.

### Office 8. Contracts and recurring jobs

- Reads: the four totals, the contracts with frequency, price, next visit,
  renewal date and status (`ContractStatus`).
- Fields of a new recurring job: Customer and location, Job template,
  Booking each visit (Fixed date, or Flexible, when due), Preferred time,
  Duration, Technician, Start date, Repeats, Ends. "Due about" is worked out
  from them (`nextDueDate`).
- Fixed date books every visit by itself. Flexible treats the frequency as
  a guide: the visit shows as due 14 days ahead and the office picks the
  day.
- "11 visits are due in the next 14 days" groups the due visits by city, so
  one area is served in one trip. "March 2027 has 38 visits booked" shows
  how full the month is before the office adds to it.
- Saves: Save and show on the board (moves on to the board). New recurring
  job should start an empty form. In the design the form is always open.

### Office 9. Forms builder

- Reads: the form and its 23 questions.
- Fields: Form name, Badge shown on jobs, and for the selected question:
  Question text, Answer type, Help text, Answer is required, Skip this
  question if.
- Saves: Save form, Export form, Add question, Duplicate, Move up, Move
  down, Replace (the Word template the PDF is made from).
- Preview on phone opens Technician 3.

### Office 10. Truck loads and disposal

- Reads: the open load of each truck with its pickups (`loadGallons`), the
  disposal report of the last load (`disposalDifference`), the manifests
  with days left (`daysLeftToSendManifest`).
- Saves: Open new load, Review and close load. A load whose received
  gallons differ from collected gallons needs a note before it closes.
- The disposal report also records who took the load and the operator at
  the facility. The facility itself is saved once in Settings.

### Office 11. Manifest and service report

- Reads: the manifest, part A hauler, part B originator, part C disposal
  facility, and the customer's service report for the same job.
- Saves: Send to restaurant and county (moves on to Truck loads),
  Download PDF.
- Part A is the company's saved details: only the driver and the tank
  gallons change from one manifest to the next. The PDF must follow the
  official state form line for line.

### Office 12. Invoices and report release

- Reads: the four totals (awaiting payment, paid this month, reports
  released, reports held), the invoices with payment state and the state of
  the report, and the selected invoice with its lines and terms.
- Saves: New invoice, Record cash or check payment, Send by email and Send
  by text (both open the customer's payment page today and should send the
  link instead).
- A payment that brings the balance to zero releases the report
  (`canReleaseReport`): the PDF is emailed once, and the job diary records
  it.
- When a visit is completed, `paymentStepOnCompletion` says what happens to
  the money: nothing when the technician was paid on site, a charge to the
  saved card, the invoice sent by itself, or the invoice waiting for the
  office. "Send the invoice as soon as a job is completed" is on in the
  design, because the client wants completing a job to start the payment
  request. INV-0117 is a draft on this screen only because job 17 is still
  in progress.

### Office 13. Settings, staff and prices

- Reads: company details, staff with portal and status, price list, trucks,
  the disposal facility, cost rates, the six rules.
- Fields: invite staff with Name, Mobile, Email, Portal.
- Saves: Invite staff, Revoke, Resend, the six rule switches
  (`CompanyRules`). Five are on in the design. "Technician can see prices"
  is off.
- The price list has an "Extra" line of $100.00 that after hours and
  emergency jobs add by themselves (`PriceListItem.appliesTo`).
- Disposal costs $0.18 per gallon, the rate the client named.
- Company details, price list, trucks, disposal facility and cost rates are
  shown read only. Editing them is not designed.

### Technician 1. Today

- Reads: the signed-in technician's bookings for today, and the truck load.
- Continue opens the job in progress.
- "Cannot do a job? Tell the office" opens Technician 1a for the next job.
  With real data, offer it on each job that has not started.

### Technician 1a. Cannot do a job

- Reads: the job and its time.
- Fields: Why (truck is full or needs the disposal run first, running late
  on the job before, cannot get into the site, truck or equipment problem,
  not available at that time), and a note for the office.
- Saves: Tell the office. Store a `HandBack`, set the booking to
  `handed_back`, and notify the office. The office then gives the job
  another time or another technician on Office 5a. Keep job goes back
  without saving.
- In this project Tell the office moves on to Office 5a, to show the
  office's side. With real data the technician goes back to Today, where
  the job is gone from the list.

### Technician 2. Job steps

- Reads: the job, site contact, access notes, the steps and which is
  current.
- Saves: On my way, Start job. On my way sends the customer a text and an
  email with the tracking link (Customer B1). Before photos opens
  Technician 2a.
- Navigate should open the maps app with the address. Call should be a
  `tel:` link.

### Technician 2a. Before photos

- Reads: the photos already taken for the question, and the answer to
  "Damage already there?".
- Works already: Take photo, From phone, the tiles, Retake, Delete, the
  damage question and its required note (`damageNoteComplete`).
- Saves: each photo, with the time, the place and the technician's name.
  Wire it in `PhotoCapture`: make the file smaller first (`photoUploadSize`,
  longest edge 1,600 pixels), show "Uploading" with the percentage, and
  keep the file on the phone to send again when there is no signal. Save
  the damage note with the ids of its photos (`DamageNote`).
- The same screen serves the "after cleaning" and "completed work area"
  questions, without the damage question. Captions ("Trap 1, lid on") have
  no field in the design: decide who writes them.
- Previous and Next move to the job and to the report today.

### Technician 3. Service report

- Reads: one question of the form with its answer so far, and the position
  ("14 of 23").
- Saves: each answer as a draft the moment it is given, so a dropped signal
  loses nothing. Photos must upload again by themselves when the signal
  comes back.
- Total gallons is added up from the traps (answer type "Number, added
  up"). The technician does not type it.
- Previous and Next move to the job and to signing today. They should move
  between questions, and Next should stop on a required question with no
  answer.

### Technician 4. Sign and complete

- Fields: Customer name, the hauler's signature, and the customer's
  signature, which is optional.
- Saves: Complete job (moves on). In one step it must store the signatures,
  finish the service report, close the visit, add the gallons to the truck
  load, create the manifest with parts A and B, and email the signed
  manifest copy to the site contact. Then apply `paymentStepOnCompletion`:
  with the rules as the design has them, the invoice goes to the customer
  by email and text, or the saved card is charged.
- Take payment opens Technician 4a. It must complete the job first, or the
  payment has nothing to belong to.

### Technician 4a. Payment on site

- Reads: what the customer owes for this visit.
- View: how the customer pays. Card on the card reader, Customer's own
  phone (QR code or link), Cash, Check.
- Saves: Charge (moves on). Store a `Payment` with channel `on_site` and
  the technician. A card goes through the payment provider's reader or the
  provider's own payment page: card numbers must never reach this server.
  Paid in full releases the service report at once (`canReleaseReport`).
- "Customer's own phone" shows the customer the payment page of the invoice
  (Customer C) as a QR code, and can text the same link.
- Tapping a card on the technician's own phone is left out on purpose. The
  client asked for web pages and no app, and the payment providers allow
  tap to pay only inside an app: Stripe lists Tap to Pay as unsupported for
  its JavaScript SDK and for server-driven integration, which work with
  smart readers only
  (https://docs.stripe.com/terminal/payments/setup-reader, read on 23 Dec
  2026), and PayPal offers it inside its own point of sale app. If the owner
  wants tap to pay, it means the provider's app beside this portal, or a
  small app of your own.
- Skip leaves the payment to the invoice, which goes to the customer by
  email and text.
- A technician sees the amount here even when "Technician can see prices"
  is off. Decide whether that is right.

### Technician 5. Job complete

- Reads: what was saved and sent, gallons now on the truck, the next job.

### Customer A. Accept quote

- Reads: the quote by a link that needs no login.
- Fields: Type your full name to accept.
- Saves: Accept quote (moves on). Store the name and the time. The job
  becomes a work order and shows under To schedule on the board.
- Download the PDF, Ask a question.

### Customer B. Quote accepted

- View and save: preferred time Mornings, Afternoons, Any time.
- Download the signed quote.

### Customer B1. Technician on the way

- Reads: `VisitTracking` by a link that needs no login: the technician, the
  truck position, the arrival time, and the access note for the site.
- It is live only between "On my way" and arrival (`trackingIsLive`). Before
  and after, show the time of the visit and no position.
- The map is a drawing (`RouteMap`). Replace it with a live map and refresh
  the position every few seconds. Call should be a `tel:` link.
- The technician's phone must share its position while the job is "on my
  way", and stop when they arrive. Tell technicians that it does.

### Customer C. Pay invoice

- Reads: the invoice by a link that needs no login.
- View: how to pay, Card or Bank transfer.
- Fields: Save card for automatic payment. When ticked, store the
  provider's token as `SavedPaymentMethod` with `autoPayAgreed`, and charge
  it after each later visit.
- Saves: Pay (moves on).
- The card field is a placeholder. Use the payment provider's hosted fields
  or checkout page. Card numbers must never reach this server.

### Customer D. Paid, report released

- Reads: the receipt and the released service report.
- Download service report.

### Customer E. Portal

- Reads: the customer's locations with next visit, things to do, service
  history with documents.
- Saves: Request a service, Choose a time. Pay now opens the payment page.
- Service report and Manifest in the history should download the document.
  A held report must not be downloadable.

## 9. Data model

`src/lib/types.ts` holds the types. Only the photo pickers and the rules
import them so far. They follow the labels on the screens.

```
Company 1 ── many Staff, Truck, PriceListItem;  1 DisposalFacility
Customer 1 ── many Location 1 ── many Trap
Customer 1 ── 0..1 SavedPaymentMethod
Location 1 ── 0..1 Contract ── creates ──> Job (source "contract")
Job 1 ── 0..1 Quote, Booking, ServiceReport, Invoice, Manifest
Job 1 ── many Photo;  ServiceReport 1 ── 0..2 DamageNote (before, after)
Booking 1 ── 0..1 HandBack;  VisitTracking while it is "on my way"
Job many ── 1 TruckLoad (through its pickup)
TruckLoad 1 ── 0..1 DisposalReport
Form 1 ── many FormQuestion;  ServiceReport holds the answers
Invoice 1 ── many Payment
```

Points that are easy to get wrong:

- Money is stored in cents, never as a decimal number of dollars.
- A job has four separate states: `JobStatus`, the booking's
  `BookingStatus`, the invoice's state and the report's `ReportStatus`. The
  steps on the job card (`JobStage`) are worked out from them.
- A contract's `pricePerVisit` replaces the price list for its visits.
- The manifest belongs to a job and to a truck load. Part C is filled from
  the load's disposal report, so every manifest of one load completes
  together.
- A service report is `held` when it is finished and the invoice is not paid
  in full.
- A photo answer holds photo ids, not one address: a question can have
  several photos.
- A saved card is the payment provider's token. Never store a card number.
- A contract is `fixed_date` or `flexible`. For a flexible one `nextVisitOn`
  is the "due about" date, not a booking.
- A job has a `category`. After hours and emergency add the price list line
  whose `appliesTo` names them.
- The damage question is asked twice, so a report holds up to two damage
  notes, one per stage. Both answers are kept even when they are "no".

## 10. Business rules

`src/lib/rules.ts`, tested in `rules.test.ts` against the numbers on the
screens. Run `npm test`.

| Rule                                      | Function                  | Example from the design                                  |
| ----------------------------------------- | ------------------------- | -------------------------------------------------------- |
| Report waits for full payment             | `canReleaseReport`        | INV-0116, $395.00 unpaid: report held                    |
| Manifest must be sent within 30 days      | `daysLeftToSendManifest`  | M-1024 removed 2 Dec: 9 days left on 23 Dec              |
| Manifest stays on file for 1 year         | `MANIFEST_KEEP_YEARS`     |                                                          |
| Gallons on a truck load                   | `loadGallons`             | L-0042: 210 + 95 + 335 + 0 = 640                         |
| Planned visits must fit on the truck      | `plannedLoad`             | Truck 1: 640 + 96 + 90 = 826 of 1,000                    |
| Collected and received gallons must match | `disposalDifference`      | L-0041: 980 collected, 940 received, 40 short            |
| Cleaning price follows trap size          | `priceForCapacity`        | 100 gallons: $220.00                                     |
| Profit estimate                           | `estimateJobProfit`       | Job 17: $170.00 - $28.00 - $9.00 - $17.28 = $115.72, 68% |
| After hours and emergency cost more       | `categoryExtra`           | Standard $0.00, after hours or emergency $100.00         |
| One address for a customer's documents    | `documentRecipients`      | Coastal Kitchens: 3 locations, one address               |
| What happens to the money at completion   | `paymentStepOnCompletion` | Job 17, no saved card: the invoice goes out by itself    |
| A flexible visit is due about every...    | `nextDueDate`             | Every 3 months from 23 Dec 2026: 23 Mar, 23 Jun, 23 Sep  |
| When a visit joins the due list           | `isVisitDue`              | Due within 14 days, or overdue                           |
| Photos are made smaller before upload     | `photoUploadSize`         | 4032 by 3024 becomes 1600 by 1200                        |
| Damage seen needs a description           | `damageNoteComplete`      | "Cracked floor tile left of trap 1. See photo 3."        |
| Tracking is live only on the way          | `trackingIsLive`          | Booking status `on_my_way`                               |

The 30 days and the 1 year come from the Florida grease waste manifest form
shown by the client. Confirm them for each state and county you serve.

The $100.00 extra and the $0.18 per gallon were said by the client in the
recording, in Gujarati and English, and reached this project through a
machine translation. Confirm both amounts with the client. The 14 days and
the 1,600 pixels are design choices, not the client's words.

## 11. Who can open what

| Role       | Opens                             | Limits                                                                                 |
| ---------- | --------------------------------- | -------------------------------------------------------------------------------------- |
| Admin      | `/office` and `/tech`             | Everything under `/office`. On `/tech` only their own assigned jobs                    |
| Technician | `/tech`                           | Only their own assigned jobs. Prices only if the rule in Settings is on. Never profit. |
| Customer   | `/portal` with a login            | Only their own locations, documents and invoices                                       |
| Customer   | `/quote/...` and `/pay/...` links | No login. The link must carry a token that cannot be guessed                           |
| Customer   | `/track/...` link                 | No login. Shows a position only while the technician is on the way                     |

Each member of staff has one role. An admin can also do a technician's work
(Drashya is an admin who drives Truck 2). Enforce all of this on the server.
Hiding a link is not access control.

Quote, payment and tracking links use plain ids in this project
(`/quote/18`). Change them to long random tokens before any real customer
gets one. A tracking link shows where a member of staff is, so it must also
stop working when the visit starts.

Photos of a customer's kitchen are private. Serve them only to signed-in
staff and to that customer, never from a public address.

## 12. Not designed yet

Decide and design these before building them:

- Login, password reset, and what each role sees first.
- The list of forms, the new customer form, the add location form, the
  invoice detail and the new invoice form.
- Editing company details, price list, trucks and cost rates.
- Editing the choices of a multiple choice question, and the rule editor
  behind "Skip this question if".
- Empty lists, loading states, error messages and field validation.
- The 3 days, Week, 2 weeks, Month and Map views of the board, dragging a
  booking, and the panel for changing one.
- Search results and the notifications list.
- Capturing a signature.
- Viewing a photo full size, writing its caption, and what a photo that
  failed to upload looks like. The "after cleaning" and "completed work
  area" photo screens follow Technician 2a and are not drawn.
- The "any damage?" question after cleaning. It follows the one on
  Technician 2a.
- Picking any other time or technician for a job handed back: Office 5a
  offers the suggested ones and sends the rest to the board.
- The tracking link before the technician sets off and after arrival.
- The card reader step of the payment provider, the QR code for the
  customer's own phone, the receipt for a payment on site, and where a
  customer removes a saved card.
- The reminder email and text before a visit, and the text a technician
  gets when a job is booked for them, moved or taken away.
- The PDFs: quote, invoice, service report, manifest.
- The emails and texts the system sends.
- What the technician portal does with no signal.
