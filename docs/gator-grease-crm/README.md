# Gator Grease CRM: design handoff

The approved design of the Gator Grease management CRM, built as a Next.js
project. All 29 screens are here as real pages with shared components, design
tokens, routes, a data model and the business rules. Taking and adding photos
already works in the browser, up to the upload.

It is a front end with the sample content from the design. There is no
database, login or API yet. [handoff-notes.md](../handoff-notes.md) says what to
wire up, screen by screen.

## Run it

You need Node.js 22.18 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000. The first page lists every screen.

`npm install` prints peer dependency warnings about ESLint 10. They come from
the versions the Next.js starter picks. Lint runs clean.

| Command          | What it does                             |
| ---------------- | ---------------------------------------- |
| `npm run dev`    | Start the development server             |
| `npm run build`  | Production build, also type checks       |
| `npm start`      | Serve the production build               |
| `npm run lint`   | ESLint with the Next.js rules            |
| `npm test`       | Tests of the business rules in `src/lib` |
| `npm run format` | Format everything with Prettier          |

## Where things are

```
src/
  app/
    layout.tsx        fonts and page title
    globals.css       design tokens and every shared style
    page.tsx          list of the 29 screens (stands in for the login)
    office/           office portal: sidebar, top bar, 15 screens
    tech/             technician portal on a phone: 8 screens
    quote/  pay/      links the customer opens on a phone: 4 screens
    track/            "technician on the way" link: 1 screen
    portal/           customer portal: 1 screen
  components/
    ui/               Button, Pill, Avatar, Tabs, CheckRow and others
    office/           Sidebar, TopBar, DispatchBoard
    mobile/           MobileShell, MobileSkeleton
    photos/           PhotoCapture (phone), PhotoDropZone (office)
    customer/         RouteMap
  lib/
    routes.ts         every URL in one place, and the sample record ids
    screens.ts        the 29 screens, used by the index page
    types.ts          data model
    rules.ts          business rules, tested in rules.test.ts
```

## Stack

- Next.js 16.5 with the App Router, React 19, TypeScript in strict mode.
- One global stylesheet with CSS custom properties. No CSS framework.
- Fonts: Inter and Space Grotesk through `next/font`.
- No other runtime dependencies.

This Next.js version differs from older ones in places (for example `params`
is a Promise, and Cache Components is on). `AGENTS.md` points coding agents to
the documentation that ships inside `node_modules/next/dist/docs/`. It is
worth reading for people too.
