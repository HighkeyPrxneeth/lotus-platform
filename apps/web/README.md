# @lotus/web

The LOTUS browser app: the public landing and pack verification pages, the staff console, the
patient PWA (a progressive web app: a website that installs like a phone app and works offline)
and the guardian vault. React 19, TypeScript, Vite, Tailwind CSS 4, Radix UI primitives
(accessible, unstyled building blocks), TanStack Query and React Router.

## Run

```sh
npm run dev                      # from the repo root: local-ledger API on :8787 + Vite on :5173
npm run dev -w apps/web          # Vite only; /api is proxied to LOTUS_API_ORIGIN (default http://127.0.0.1:8787)
LOTUS_API_ORIGIN=http://127.0.0.1:8790 npx vite --port 5180   # a second stack side by side
```

| Script                           | What it does                                                         |
| -------------------------------- | -------------------------------------------------------------------- |
| `npm run typecheck -w apps/web`  | Strict TypeScript for `src/` (bundler resolution) and the configs    |
| `npm test -w apps/web`           | Vitest + Testing Library in jsdom                                    |
| `npm run build -w apps/web`      | Production build into `dist/`, including the offline service worker  |
| `npm run e2e:supply -w apps/web` | Drives the supply chain through the real UI and captures its screens |

The API serves `dist/` in production (`npm start` at the root).

## Structure

```
src/
  main.tsx              entry: providers + router, registers the service worker in production
  styles.css            Tailwind entry: fonts, tokens, base layer
  design/               the design system, shared with the mobile design in /mobile
    tokens.css          color, type, radius, motion and role tokens: light, dark, high contrast
    fonts.css           self-hosted Inter and JetBrains Mono (Latin subsets)
    theme.tsx           ThemeProvider / useTheme (theme, high contrast, text size; persisted)
    haptics.ts          the eight haptic patterns and the on/off setting
    components/         one component per file; import everything from "@/design"
  lib/
    api/                typed client, endpoint functions, TanStack Query hooks, response types
    patient/            encrypted vault, credentials, recall matching, Groth16 proofs
    console/            supply, recall, document and form logic for the staff screens
    i18n/               translation lookup and patient messages (en, hi, kn, te)
    ledger.tsx          ledger status / activity / SSE stream hooks
    format.ts, roles.ts, storage.ts, encoding.ts
  app/                  router, providers, shells (console, patient, guardian, public layout)
  features/<area>/      screens: landing, auth, verify, console/<section>, patient, guardian, design
  data/fda-replay.json  sample openFDA enforcement events for the regulator's replay lab
  types/                declarations for workspace packages used from the browser
public/                 manifest, icons, theme-init.js, sw.js template, zk -> packages/zk/artifacts
e2e/screenshots.ts      visual review script (see below)
e2e/supply-flow.ts      end-to-end run of the supply chain against a throwaway ledger
e2e/patient-flow.ts     patient, guardian and recovery journey
e2e/care-flow.ts        care, safety and administration journey (see below)
e2e/support/            shared stacks, seeding and page helpers for those journeys
```

`public/zk` links to the shipped proof artifacts (the compiled circuit and its proving key); the
browser loads `/zk/lotus_membership.wasm` and `/zk/lotus_final.zkey`, and the service worker saves
them on the device with the app shell, so proofs can be made offline.

## Design tokens

Tokens are CSS variables in `src/design/tokens.css`, defined on `:root` / `[data-theme="light"]` and
`[data-theme="dark"]`, and exposed to Tailwind through `@theme inline`. Use the utilities, never raw
colors:

| Group    | Utilities                                                                                                                                                 |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Surfaces | `bg-bg` (page), `bg-surface` (cards), `bg-surface-2/3` (fills, hover), `border-border`, `border-border-strong`                                            |
| Text     | `text-fg`, `text-fg-muted`, `text-fg-subtle`                                                                                                              |
| Accent   | `bg-accent`, `text-accent-fg`, `bg-accent-soft`, `text-accent-text`, `ring` / `ring-soft`                                                                 |
| Semantic | `success`, `warning`, `danger` (`danger-solid` for filled buttons), `info`, each with `-soft` and `-text`                                                 |
| Type     | `text-xs` 12 · `text-sm` 13 · `text-base` 14 (body) · `text-lg` 16 · `text-xl` 20 · `text-2xl` 24 · `text-3xl` 32 (`4xl`/`5xl` only for the landing hero) |
| Radius   | `rounded-md` 10px for controls, `rounded-lg` 14px for cards                                                                                               |
| Motion   | 120–200 ms `ease-out`; `animate-pulse-dot`, `animate-shimmer`, `animate-pop-in`, `animate-sheet-in-*`; all disabled under `prefers-reduced-motion`        |

Rules: 4px spacing grid; 1px hairline borders instead of heavy shadows; semantic color always
paired with an icon or a word; quantities use `tabular-nums`; monospace only through `<Hash>` or for
lot codes. Any subtree can be forced into a theme with `data-theme="dark"`.

The theme is applied before first paint by `public/theme-init.js` (an external file because the
API's Content-Security-Policy forbids inline scripts) and kept in sync by `ThemeProvider`.

## Components

The live catalog is the **`/design`** route: every component in light, dark or side by side.
Everything is exported from `@/design`:

Button, IconButton, Input, PasswordInput, Textarea, Select, Checkbox, Switch, Field, Card
(+ CardHeader/CardBody/CardFooter), Badge, StatusPill, Stat, DataTable, Tabs, Dialog, Sheet,
DropdownMenu, Tooltip, Toaster/toast, Skeleton, Spinner, EmptyState, Callout, Hash, Kbd,
CustodyTrail, QRCode, QrScanner, PageHeader, Section, ThemeToggle, ThemeSegmented, Logo, LiveDot.

- Wrap form controls in `<Field label hint error>`; the control picks up its id, description and
  `aria-invalid` automatically.
- Loading content uses `<Skeleton>`; spinners appear only inside buttons (`loading`).
- Show success only after the ledger commits: use `useCommand()` and toast in `onSuccess`, or
  `toast.promise` for long operations.
- API errors are `ApiError` instances whose `message` is already plain language; render it with
  `<Callout tone="danger">{errorMessage(error)}</Callout>`.

## Data

`src/lib/api/endpoints.ts` has one function per API route with the exact request and response
shapes; `src/lib/api/queries.ts` wraps them in hooks (`useSession`, `useWorkspace`, `useCommand`,
`usePublicFeed`, `useVerify`, …). `runCommand` keeps a stable request id per (command, payload,
session) until the outcome is known, so retrying after a timeout never records twice.

`src/lib/ledger.tsx` reads `/api/ledger/status`, `/api/ledger/activity` and the live stream
`/api/ledger/stream` (server-sent events: one long-lived response the server keeps writing to). These routes are optional: on a 404 the hooks fall back to `/api/session`
(mode and network, no block height) and the activity drawer explains that no feed is available.
`<LedgerStreamProvider>` opens one stream per shell and merges events into the query cache.

## Routes

| Path                            | Screen                                                           |
| ------------------------------- | ---------------------------------------------------------------- |
| `/`                             | Landing                                                          |
| `/login`                        | Staff sign-in (`?next=/console/...`)                             |
| `/setup`                        | First-run operator account (host computer only)                  |
| `/join/:token`, `/join?invite=` | Accept a staff invitation                                        |
| `/verify`                       | Public pack verification (`?code=&lot=&namespace=` auto-runs)    |
| `/console/:section`             | Staff console; sections come from `src/app/console/sections.tsx` |
| `/patient/*`                    | Patient app: home, medicines, code, settings, alerts, recovery   |
| `/guardian/*`                   | Guardian vault: share, accept                                    |
| `/design`                       | Design system gallery                                            |

Every route is lazy-loaded.

## Adding a console section

1. Register it in `src/app/console/sections.tsx`:

   ```tsx
   {
     id: "recall-review",                       // URL /console/recall-review and folder name
     label: "Recall review",                    // sidebar and ⌘K
     title: "Recall review",                    // page title
     description: "Check acknowledgements before closing a recall.",
     icon: <ClipboardCheck />,
     group: "Safety",
     roles: ["regulator"],
     load: () => import("@/features/console/recall-review"),
   },
   ```

2. Create `src/features/console/recall-review/index.tsx` with a default export that starts with a
   `<PageHeader>` and reads data through `useWorkspace()` or a hook in `src/lib/api/queries.ts`.

The route, sidebar entry, breadcrumb, command-palette item and role gate all come from the
registry entry. Keep screens under ~400 lines; split tables, forms and dialogs into sibling files.

## Visual review

```sh
npm run demo                                                          # API and web app on port 8787
LOTUS_STAFF_EMAIL=northside@lotus.test LOTUS_STAFF_PASSWORD=Lotus-demo-passphrase-2026 \
  node apps/web/e2e/screenshots.ts http://127.0.0.1:8787 apps/web/test-results/screens
```

Run both from the repository root, the second in another terminal once the demo prints its
accounts. Without the two variables the script signs in as `pharmacy@lotus.test`. It captures each key screen at 1440px and 390px in light and dark, and fails
on console errors or horizontal scrolling at 360px. `test-results/` is git-ignored.

## Care journey

```sh
CHROMIUM_PATH=/usr/bin/chromium npm run e2e:care -w apps/web
```

Starts its own API (throwaway data, port 8802) and Vite (5182), seeds through the API with real
anonymous proofs, then drives the browser: an operator approves an organization and invites staff,
the invited prescriber issues a permit, a regulator imports notices, recalls a lot, sees
acknowledgements and reads a decrypted report, an auditor reads the journal, and a regulator replays
a notice in the sandbox profile. Every care section is then screenshot into
`test-results/care/` at 1440px and 390px in both themes, which takes a few minutes because the API
rate-limits each client address.
