# CRM requirements

Dec 23, 2026 · @Chinmay

## Summary

ServiceM8 is job management software for field service businesses. One job record carries the customer, quote, schedule, checklist, photos, forms, invoice and payment from first call to paid.

The client video shows ServiceM8 set up for a grease trap cleaning business that serves restaurants, plus the client’s plan to replace it with their own CRM and later offer it to other grease trap cleaning companies. The product to build is therefore a grease trap service CRM for many companies, with three browser portals: office, technician and customer.

The approved design is a set of 29 [screens](https://claude.ai/artifact/NH6svptLFqbJPXwJKzRAJs). The folder `gator-grease-crm` holds the same screens as a Next.js prototype.

## What you can and cannot copy

Build the same kind of workflow with your own code, name, logo, icons, wording and screen design. [ServiceM8’s terms](https://www.servicem8.com/terms-of-service) forbid copying or reverse engineering its software, and restrict AI agents and bots on its service. Do not point Claude at a ServiceM8 account to clone it. Have a lawyer check before selling the product to others.

## What the client video shows

The recording is a 34-minute screen share. The client walks through their live ServiceM8 account for a grease trap cleaning business, then shows the plan for their own CRM. Times are minutes and seconds into the video.

Every screen was read. The speech is Gujarati mixed with English. On 24 December 2026 all 34 minutes were machine translated to English, and the points the client made only out loud are listed under “What the client said out loud” below. A machine translation of mixed speech makes mistakes, so confirm every amount in that list with the client.

### Forms builder (0:00 to 6:25)

- A list of forms, with create, edit, duplicate and export.
- Each form has a name, a badge that marks jobs needing it, and a Word template that turns answers into a branded PDF.
- Questions can be added, removed, reordered and duplicated.
- Each question has text, help text, a template field code, a mandatory switch, a type and a “skip this question if” rule.
- Question types: text, long text, number, photo, single choice, multiple choice and signature.
- The client’s service report form asks for:
  - Removal date, driver name and tank gallons.
  - Site access and safety checks: customer, address and county verified, check-in or after-hours access, unit location and capacity confirmed, protective gear worn, cones set, gas monitor, no tank entry, lid and area inspected.
  - Photo before cleaning.
  - Unit condition and location for each trap, grease thickness and sludge thickness in inches.
  - Gallons removed for trap 1 and traps 2 to 8, total gallons, gray water gallons, and gallons of fats, oils and grease.
  - Pumping, cleaning and inspection checks, then a photo after cleaning.
  - Restoration checks: refilled with clean water, lids secured, drainage verified, no leaks or backups. Photo of the finished work area.
  - Service result: completed, completed with exceptions, or partial. Findings and recommendations.
  - Hauler name and signature with a certification line, customer name, and an optional customer signature.

### Grease waste manifest (6:25 to 8:00, again 26:50 to 31:30)

- The Florida “Grease Waste Service Manifest” has three parts.
- Hauler: company, address, contact, license number, truck capacity, gallons in tanks 1 to 4, driver and removal date.
- Originator, meaning the restaurant: company, address, county, contact, whether service was in business hours, trap type, trap condition, gallons removed from traps 1 to 8, and both signatures. The driver leaves a signed copy on site.
- Disposal facility: name, address, disposal date, total gallons received, permit status, ticket number, and hauler and operator signatures.
- The form states that the hauler sends the completed manifest to the restaurant and the county within 30 days, and that copies are kept for one year.
- A branded PDF “Grease trap service report” is produced per job, with pickup details, measurements, three photos and the signatures.

### One job from start to paid (8:05 to 17:15)

1. New job: find or create the customer, address, status, category, purchase order number, description filled from a job template, attached form, and site contact.
2. Invite staff: name, email and mobile. The person receives login details by email and text.
3. Billing tab: billing address, quote text, and lines picked from a price list set by gallon band, such as 25 to 50 gallons at $175 and 51 to 100 at $220. A discount line, subtotal, tax and total.
4. Send quote: email from a template with the PDF attached and an online link.
5. Customer page: view the estimate, ask a question, and accept with a typed signature.
6. On acceptance the job moves to Work Order by itself, the job diary records it, and the office gets a notification.
7. Schedule: choose who can do the job and the duration, see suggested time slots, send times to the customer, and save the booking.
8. The booking appears on the dispatch board under that staff member.
9. Mark Completed, then send the invoice by email or text with an online payment link and payment terms.

### Recurring jobs and dispatch board (17:40 to 22:20)

- Recurring job: customer, job template, automatic scheduling, time, duration, staff member, start date, frequency from weekly to every 3 months, end date or never, and a preview of the next bookings.
- Edit booking: change duration, date, time or staff, or cancel.
- Dispatch board: one row per staff member, with views for day, 3 days, week, 2 weeks and month. It has named queues, a map, tasks, a recurring jobs list and an “action required” list.
- The technician fills the form on the job one question at a time, with Previous and Next.

### The client’s plan for their own CRM (23:40 to 26:35 and 32:25 to 33:43)

The client showed ChatGPT conversations that plan their replacement for ServiceM8. They said:

- No mobile app. Technicians upload photos and fill in forms in the phone’s web browser.
- Three browser portals on one database: office and management, technician, and customer.
- Later, offer the CRM to other grease trap cleaning companies.

The plan separates three records:

- **Pickup report**, which the client calls GatorPick or GatorClean. One per visit, with the checklist, photos, measurements and signatures. The PDF goes to the customer only after full payment.
- **Truck load**, which the client calls GatorLoad. Running gallons on the truck and remaining capacity. Each pickup is logged against a load number.
- **Disposal report**, which the client calls GatorDrop. One per truckload, for internal use: facility, date, total gallons disposed, linked jobs and manifest numbers, ticket photo and operator signature. The truck collects from many restaurants and empties once or twice a week.

The plan also lists:

- Customers: one owner with many restaurant locations. Each location has trap size and count, service frequency, contract price, map position, contacts, access instructions and gate codes, trap photos, service history, next cleaning date, unpaid invoices and compliance documents. One combined invoice across locations is an option.
- Scheduling: day, week and month calendar, drag and drop, technicians and trucks, recurring and emergency jobs, route planning, reminders and overdue service alerts.
- Technician portal: only assigned jobs, with large buttons for navigate, call, on my way, start job, before photos, checklist, pickup report, after photos, customer signature and complete job. Drafts save by themselves, photos are compressed, and uploads retry on poor signal.
- Maintenance contracts: renewals, expiring agreements, missed services, yearly price increases, signed agreements, expected recurring revenue and cancellation requests.
- Dashboard: monthly revenue, unpaid invoices, recurring contract value, today’s jobs, overdue services, open estimates, gallons collected this month, gallons awaiting disposal, pending compliance reports and average revenue per job. Job profit is the invoice minus labor, fuel, disposal cost and other expenses.
- Automation: when an invoice is fully paid, send the report PDF once and log it in the job diary. Other triggers are form submitted, job status changed and photo attached.
- Eight phases: portals; scheduling, dispatch, trucks and recurring jobs; pickup, load and disposal records; estimates, invoices, payments and report delivery; contracts and compliance; AI assistant, email, text and automation; onboarding, subscriptions and branding for other companies; migration from ServiceM8 and testing.
- Estimated running cost of $50 to $205 a month for hosting, database, storage, automation, AI, text messages, maps and backup.

The chat reports phase 1 of the client’s own build as live. This review could not check that system.

### What the client said out loud

The client explains more than the screens show. The whole recording was translated on 24 December 2026 and compared with the requirements, the design and the Next.js build. Times are where the passage starts. “New” means the point was missing before that date.

| Time | What the client said | Status | Where it is now |
| --- | --- | --- | --- |
| 0:26 | The report records the removal date, the driver and the tank gallons. The technician verifies name, address and county, and whether the visit is in business hours or after hours. | Already covered | Requirement 8, Office 9, Technician 3 |
| 1:19 | If the customer does not know the size of the trap, the crew estimates it. | New | Requirement 3, Office 3 |
| 2:02 and 4:54 | Before cleaning, the technician photographs the trap and the area around it and notes any damage, inside or outside, because a customer once claimed the crew broke something. After cleaning he takes photos again and asks about damage again. | New: photo upload and the damage note | Requirement 7, Technician 2a, Office 4a |
| 7:38 | The state manifest must be recreated in exactly the same pattern as the official form. | Covered, now stated | Requirement 10, Office 11 |
| 8:01 | This is the service CRM. A sales CRM was made earlier, and a signed contract there leads to a job here. | Open question | Questions for the client |
| 8:22 | One account has a fixed phone and email. Each store sits under it with its own address: 10 stores, but one place to send emails. | New | Requirement 2, Office 7 |
| 12:11 | Jobs are standard, after hours or emergency. After hours and emergency cost $100 extra. | New | Requirement 3, Office 3, 5 and 13 |
| 16:41 | Completing the job sets the status to completed, and that should trigger the payment request to the customer. The invoice has a payment link for card or bank details. | New: the office had to prepare each invoice | Requirement 11, Office 4 and 13, Technician 5 |
| 17:49 | Repeat visits are due about every 3 months, not on a fixed date. The due job should come back to the dashboard. The owner wants to see how busy a month is and plan visits by area. | New | Requirement 6, Office 5 and 8 |
| 19:32 | The customer gets a reminder by email and by text message before a visit, so it is no surprise. Twilio was named for the texts. | Partly covered, now a rule | Requirement 5, Office 13 |
| 19:51 | Payment details are collected once. Later visits are charged automatically. | New | Requirement 11, Customer C, Office 7 |
| 20:14 | “We take PayPal and Stripe. Stripe is cheaper.” On site, the technician takes a card payment on the phone through PayPal. | New, with a limit explained below | Requirement 11, Technician 4a |
| 20:40 | The technician is told about the day’s job. If he cannot go, the office has two options: reschedule the appointment, or assign another technician. | New | Requirement 5, Technician 1a, Office 5a |
| 22:43 | Every detail is typed in as an input and photos are uploaded straight from the phone, in order. No app, a web address. One technician today. | New: photo upload was one line of text | Requirement 7, Technician 2a |
| 25:26 | The customer record keeps the service address, GPS position, property manager, trap location and a photograph. The technician portal has navigate and call. | Already covered | Office 7, Technician 2 |
| 26:14 | The customer is told the technician is on the way and can follow him live, like a food delivery order. | New | Requirement 12, Customer B1 |
| 26:58 | On the manifest the company details never change. Only the driver and the tank gallons change from job to job. | New | Requirement 10, Office 11 |
| 27:49 | There is one disposal facility and its details are fixed. Each disposal records how much was emptied, who took the load there and the operator at the facility. The truck is not emptied after every job: it collects until it holds roughly 500 to 1,000 gallons. | New | Requirement 9, Office 10 and 13 |
| 29:20 | A 100 gallon job is charged about $200. The facility charges 18 cents per gallon. Other costs are technicians, vehicles, transport, marketing and the system. | New: the design used 15 cents | Requirement 13, Office 3, 4 and 13 |
| 33:26 | A remark about paying for software for one month. The translation does not make it clear. | Not used | Questions for the client |

Card payment on site has a limit. The client wants web pages and no app, and wants the technician to take a card on the phone. The payment providers allow tap to pay on a phone only inside an app: Stripe lists Tap to Pay as unsupported for its JavaScript SDK and for server-driven integration, which work with card readers only ([Stripe Terminal reader options](https://docs.stripe.com/terminal/payments/setup-reader), read on 23 December 2026), and PayPal offers it inside its own point of sale app. From a web page the choices are a card reader that the system talks to, or the customer paying on their own phone from a QR code or link. The design shows these two. Tap to pay would mean the provider’s app beside the portal, or a small app of your own.

The translation was made by speech recognition software, not by a person. Amounts heard in it are $100 extra, 18 cents per gallon, $200 for a 100 gallon job and 1,000 gallons on the truck. Confirm each one with the client before it becomes a price or a rule.

## Requirements

These requirements come from the client video and the ServiceM8 review. “Video” marks a point seen in the recording. “Plan” marks a point from the client’s own CRM plan shown in it. “Spoken” marks a point the client said out loud, taken from a machine translation of the recording. “Proposed” is a suggestion the client has not seen.

### People and portals

| Role | Portal | Main work | Sees |
| --- | --- | --- | --- |
| Platform owner | Admin | Signs up companies, plans and billing | All companies |
| Admin | Office and technician | Settings, staff, prices, forms, templates, customers, quotes, scheduling, invoices, and visits like a technician | Own company |
| Technician | Technician | Does the visit and fills the report on a phone browser | Assigned jobs only |
| Customer | Customer | Accepts quotes, pays, views history and documents | Own locations only |

### Records to store

| Record | Key fields |
| --- | --- |
| Company | Name, logo, address, phone, email, website, hauler license number, plan |
| Customer | Owner name, billing contact, billing address, payment terms, one address for all documents, saved payment method |
| Location | Customer, service address, county, map position, onsite contact, property manager, access instructions, gate codes, business hours |
| Trap | Location, type (interceptor or trap, inside or outside), capacity in gallons (measured, or estimated by the crew), position, photos |
| Contract | Location, frequency, booking type (fixed date or flexible), price, start and end dates, yearly increase, signed agreement |
| Truck | Name, capacity in gallons, tanks 1 to 4 |
| Job | Number, location, status, category, template, description, purchase order number, technician, truck, booking time, duration |
| Quote and invoice | Job, lines, discount, tax, total, acceptance signature, payment status, terms |
| Price list item | Name, gallon band, price |
| Form and answers | Questions, types, rules, answers, photos, signatures, PDF |
| Truck load | Load number, truck, pickups with gallons, running total, remaining capacity |
| Disposal report | Load, facility, date, gallons disposed, who took the load, facility operator, ticket number and photo, operator signature |
| Manifest | Hauler, originator and disposal parts, signatures, date sent |
| Diary entry | Job, author, time, type, text or file |
| Photo | Job, stage (before cleaning, after cleaning, work area, other), caption, time, place, taken by, added by technician or office |
| Damage note | Job, stage (before or after cleaning), damage seen or not, description, photos, time, recorded by |
| Disposal facility | Name, address, permit number, phone, price per gallon |
| Saved payment method | Customer, provider, the provider’s token, card brand and last 4 digits, agreement to automatic payment. Never the card number. |
| Job handed back | Booking, technician, reason, note, time, what the office chose |

### Job flow

1. **Quote.** The office creates the job and sends the estimate.
2. **Work order.** Set automatically when the customer accepts online.
3. **Scheduled.** A booking exists with a technician, truck and time.
4. **In progress.** The technician tapped Start job.
5. **Completed.** The pickup report is signed and the record locks.
6. **Invoiced, then paid.** Full payment releases the service report to the customer.

A job can also end as Unsuccessful, with a reason. A truck load runs beside the jobs: it opens before the first pickup, collects gallons from each job, and closes when the disposal report is signed and the volumes match.

### 1. Companies, staff and portals

- Each company’s data is separate from every other company’s. (Plan)
- Three browser portals share one database: office, technician and customer. No mobile app is needed. (Plan)
- The office invites staff by name, email and mobile. The person gets login details by email and text. (Video)
- The office assigns each login to a portal and can revoke access at once. (Plan)
- Company name, logo, address, license number, phone, email and website are stored once and printed on every document. (Plan)

### 2. Customers and locations

- One customer owns many restaurant locations. (Plan)
- Each location stores its traps, service frequency, contract price, contacts, access instructions, gate codes and trap photos. (Plan)
- A location page shows service history, next cleaning date, unpaid invoices and compliance documents. (Plan)
- Invoices can go per location, or as one combined invoice per customer. (Plan)
- One account holds the fixed phone and email. Every store sits under it with its own address, and quotes, invoices, reports and manifests for all stores go to the account’s one address. A store can add a copy address. (Spoken)

### 3. Jobs and templates

- A new job takes a customer and location found by search or created on the spot, plus category, purchase order number, description and site contact. (Video)
- A job template fills in the description, the required form and the price lines. (Video)
- Every note, message, form, photo, status change and customer action appears in a job diary with author and time. (Video)
- A badge on a job marks which form must be completed. (Video)
- The admin can add named queues for jobs on hold. (Video)
- A job has a category: standard, after hours or emergency. After hours and emergency add a fixed extra charge from the price list, $100 in the client’s words. The extra shows on the quote, the job and the board. (Spoken)
- When the customer does not know the trap size, the office marks the size as estimated by the crew, and the technician confirms it on the first visit. (Spoken)

### 4. Estimates and online acceptance

- Quote lines come from a price list set by gallon band, with discount lines and tax. (Video)
- The office emails the quote from a template with the PDF attached and an online link. (Video)
- The customer views the estimate, asks a question, or accepts with a typed signature. (Video)
- Acceptance moves the job to Work order, writes to the diary and notifies the office. (Video)

### 5. Scheduling and dispatch

- The board shows one row per technician, with views for day, 3 days, week, 2 weeks and month. (Video)
- Unscheduled jobs, queues, a map and an “action required” list sit beside the calendar. (Video)
- Adding a booking sets technician, truck, time and duration. Drag and drop moves it. (Video, Plan)
- The system suggests open time slots and can send them to the customer. (Video)
- A booking can be edited or cancelled. (Video)
- The board warns when a truck’s planned gallons exceed its remaining capacity. (Proposed)
- Emergency jobs can be added to today’s schedule. (Plan)
- Customers get an appointment reminder, and the office gets an alert for overdue services. (Plan)
- The technician gets a text when a job is booked for them, moved or taken away. (Spoken)
- A technician who cannot do a job says so on the phone, with a reason and a note. The job goes back to the office, which has two choices: reschedule the appointment, or assign another technician. The customer hears the new time from the office by text and email, and the diary keeps the reason and the choice. (Spoken)
- Reminders before a visit go by email and by text message. The client named Twilio for the texts. (Spoken)

### 6. Recurring service and contracts

- A recurring job is made from a template with technician, time, duration, start date, frequency from weekly to every 3 months, and an end date or none. (Video)
- The screen previews the next bookings before saving. (Video)
- A maintenance contract creates its upcoming appointments by itself. (Plan)
- The office tracks renewals, expiring agreements, missed services, yearly price increases, signed agreements, expected recurring revenue and cancellation requests. (Plan)
- A contract is booked in one of two ways. Fixed date: every visit is created on its date. Flexible: the visit is due about every 3 months, joins a due list 14 days ahead, and the office books it together with other visits in the same area. (Spoken. The 14 days is proposed.)
- Before booking, the office can see how many visits fall due in a month and in which areas. (Spoken)

### 7. Technician portal

- The technician sees only assigned jobs: today’s list with time and status. (Plan)
- Large buttons cover navigate, call customer, on my way, start job, before photos, checklist, pickup report, after photos, customer signature and complete job. (Plan)
- Photos come straight from the phone camera in the browser and are compressed before upload. (Plan)
- Answers save as a draft by themselves, and uploads retry on poor signal. (Plan)
- Completing the job locks the record. (Plan)
- Before cleaning, the technician photographs each trap and the area around it. Photos are taken with the phone camera or chosen from the phone, show whether they have uploaded, and can be retaken or deleted until the report is signed. (Spoken)
- With the photos the technician answers “any damage?”. If yes, a description is required and is tied to the photos. The question is asked again after cleaning. The office sees the photos and the damage note on the job, with the time, the place and the technician’s name. (Spoken)
- The office can add photos to a job from a computer, filed as before cleaning, after cleaning, work area or other. Photos are locked when the report is signed. (Proposed)
- Tapping On my way sends the customer a text and an email with a link that shows the technician’s position and arrival time live, until the visit starts. (Spoken)
- After the signatures the technician can take payment on site by card, cash or check. Paid in full releases the service report at once. (Spoken)

### 8. Forms builder and service report

- The admin builds forms without a developer: add, remove, reorder and duplicate questions. (Video)
- Question types are text, long text, number, photo, single choice, multiple choice and signature. (Video)
- Each question can be mandatory, carry help text and be skipped by a rule based on an earlier answer. (Video)
- The technician answers one question per screen with Previous and Next. (Video)
- Answers fill a branded PDF template. Company and customer details are filled in from records, not typed. (Video, Plan)
- A starter “grease trap service report” form ships with the product, with the questions listed under the forms builder section above. (Video)
- Total gallons is calculated from the per-trap entries. (Proposed)

### 9. Truck loads and disposal

- A truck load is opened before the first pickup, and its number is the load ID. (Plan)
- Each pickup adds its gallons to the load. The truck’s running total and remaining capacity are always visible. (Plan)
- One disposal report per truckload records facility, date, gallons disposed, ticket number, ticket photo and operator signature. (Plan)
- The system compares gallons collected with gallons disposed and flags a difference. (Plan)
- Disposal reports are internal and are not sent to customers. (Plan)
- The disposal facility is saved once in settings, with its name, address and permit details, and is printed on every manifest. (Spoken)
- Each disposal report also names who took the load to the facility and the operator who received it. (Spoken)

### 10. Grease waste manifest

- The system fills the manifest from the company, job, pickup report and disposal report. (Proposed, from the form in the video)
- The driver and the restaurant sign on site, and the restaurant gets its signed copy at once. (Video)
- The disposal part is completed when the load is emptied. (Video)
- A list shows manifests not yet sent to the restaurant and the county, with days left out of 30. (Proposed, from the form in the video)
- The manifest deadline does not wait for payment. (Plan)
- Manifest layout, deadline and retention period are settings per state, because other states use other forms. (Proposed)
- The manifest PDF must match the official form line for line. The company details are fixed. Only the driver, the tank gallons and the customer details change from job to job. (Spoken)

The form in the video is Florida’s, and it states the 30-day and one-year rules. Have an environmental advisor confirm the rules for each state before launch.

### 11. Invoices, payments and report release

- Completing a job produces an invoice from the accepted quote lines. (Video)
- The invoice goes by email or text with an online payment link and payment terms, such as cash on delivery or 7 days. (Video)
- When the invoice is fully paid, the service report PDF is emailed to the customer once, and the diary records it. (Plan)
- An unpaid job never releases its report. (Plan)
- Completing a job sends the invoice with its payment link to the customer by email and text, without the office doing anything. The company can turn this off. (Spoken)
- A customer can save a card or bank account when paying and agree to automatic payment. Later visits are then charged when the job is completed, and the customer gets the receipt and the report. (Spoken) Built for cards only: a bank payment takes days each time and can still fail.
- The product works with Stripe and PayPal. The client said Stripe is cheaper and that PayPal is used on site today. (Spoken) Built with Stripe. PayPal is not connected.
- A card is taken on site with a card reader the system talks to, or on the customer’s own phone from a QR code or link. Tap to pay on the technician’s phone needs an app, as explained under “What the client said out loud”. (Proposed) Built: the QR code. A payment on the company’s own card reader is recorded by hand.
- When an online payment fails, by card, Apple Pay, Google Pay, bank or saved card, the customer gets an email with the link to pay again. (Spoken)
- An admin gives money back from the invoice, all of it or a part. After a refund nothing is owed. When the customer’s bank takes the money back, the invoice is due again. (Proposed)

### 12. Customer portal

- A customer logs in and sees only their own locations. (Plan)
- They can view and accept estimates, pay invoices, and see upcoming visits and service history. (Plan, Proposed)
- Paid service reports and manifests can be downloaded. (Plan)
- A customer follows the technician’s arrival from a link, without logging in. The link stops showing the position when the visit starts. (Spoken)

### 13. Dashboard and job profit

- The owner’s dashboard shows monthly revenue, unpaid invoices, recurring contract value, today’s jobs, overdue services, open estimates, gallons collected this month, gallons awaiting disposal, pending compliance reports and average revenue per job. (Plan)
- Job profit is the invoice minus technician labor, fuel, a share of disposal cost and other expenses. (Plan)
- Disposal cost in the profit estimate uses the facility’s price per gallon, 18 cents in the client’s words. The other costs the client named are technicians, vehicles, transport, marketing and the system. (Spoken)

### 14. Selling to other companies

- A new company signs up, enters its details and logo, and starts with the starter form and templates. (Plan)
- Each company pays a subscription. (Plan)
- Each company’s documents and portals carry its own branding. (Plan)

### Leave for later

AI assistant, route planning, accounting sync, a native mobile app, a Google review QR code on reports, automation through an outside tool such as n8n, and moving old data out of ServiceM8.

## Questions for the client

- [ ] Is the new product for grease trap cleaning, for industrial used oil, or for both? The video shows only grease trap cleaning.
- [ ] The client’s chat shows their own CRM with phase 1 live. Should the new product continue that system, or start fresh under a new name?
- [ ] Who owns the product and its name: the client, you, or both?
- [ ] Which states will the first companies work in? The manifest in the video is Florida’s.
- [x] Which online payment provider should invoices use? Stripe.
- [ ] How many jobs, technicians and trucks does the client run in a month?
- [ ] Must customers always pay before they receive the service report, or can some pay on account?
- [ ] Which accounting software do they use?
- [ ] Are the points under “What the client said out loud” right? They come from a machine translation of the recording.
- [ ] Is the extra for after hours and emergency $100 for every customer, and from which hour does after hours start?
- [ ] How should a card be taken on site: a card reader, the customer’s own phone, or the payment provider’s app? Tap to pay on the technician’s phone needs an app.
- [ ] Which provider takes which payment: Stripe for invoices and saved cards and PayPal on site, or one provider for everything?
- [ ] Should a signed contract in the sales CRM create the customer and the first job here?
- [ ] Is the disposal price 18 cents per gallon, and how often is a truck emptied?
- [ ] How long are photos kept, and may a customer see them before paying?
- [ ] How fast must an admin decide what happens to a job a technician hands back?
- [ ] May a technician see the amount when taking payment on site, while prices stay hidden elsewhere?
- [ ] What did the remark about paying for software for one month, at 33:26, mean?

## Review as the business owner

These points came from reading the design as the person who owns the trucks and the bank account.

**Decisions only the owner can make**

- [ ] A restaurant on 7-day terms may need its report for an inspector before it pays. Should some customers get the report on account? The design holds it for everyone.
- [ ] Which price wins when the gallons removed fall outside the contract’s band: the contract price or the price list?
- [ ] What happens on part payment? The design releases the report only at a zero balance.
- [ ] How large a gap between collected and disposed gallons needs an explanation?
- [ ] What are the real costs for labor and fuel? The design uses made-up rates for both. Disposal uses 18 cents per gallon, the figure the client said.
- [ ] May technicians see prices? The design hides them, except the amount due when a technician takes payment on site.
- [ ] Should the invoice go out by itself the moment a job is completed? The design now does this, because the client asked for it. Settings can turn it off.
- [x] Who may decide about a job a technician hands back: the owner only, or office staff too? Any admin. Staff are either an admin or a technician.
- [ ] How will a card be taken on site: a card reader, or the customer’s own phone?

**Still missing for an owner**

Reports by customer and by technician, an export for the accountant, technician hours and pay, and moving existing customers out of ServiceM8.
