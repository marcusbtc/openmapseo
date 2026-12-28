# Design

One set of tokens. Public pages and the signed-in shell read them from `src/ui/styles/tokens.css`. The scales were read from the ten palette photos (Paper through Crimson). Do not add a second palette.

The signed-in app puts a navy menu (`--color-navy-side` `#061d33`) beside a light work area. The page sits on `--color-page` `#F6F7F2`, cards are ghost white `#FEFFFA` with a soft navy shadow instead of a border, and navy `#092742` is the ink. Neon pear `#D1E231` is the one accent: the single main action of a screen (navy text on it), the current menu item, the health ring and the logo dot. A screen has one pear button; every other action is a secondary button. Links use navy, never the pear. Focus uses navy on light and the pear on navy. Rank 1 to 3 and success use Sage, the middle rank and warnings use Amber, a bad rank and errors use Crimson. Text is Geist: body at 400, controls at 500, headings and numbers at 600. Every label is in sentence case, also over a value, a list or a column: 12px at 500. Big numbers (`oml-num`, a score, a balance) are in Geist. Geist Mono is for code and for small figures that line up in a table, a chart or a map pin (`oml-mono`, `oml-pin`).

A top bar (`cx-topbar`, `src/features/shell/topbar.tsx`) sits over every screen. It names the section and the screen, shows the business in use, opens the command palette (⌘K or Ctrl K) and shows the credit balance.

Each named section of the menu (`cx-nav-group`, `src/features/shell/nav-section.tsx`) opens and closes from its name. Every section starts open, and the browser keeps the ones the person closed. A closed section still shows the current screen. The narrow menu has no section names, so it always shows every icon.

## Color

| Token | Value | Use |
|---|---|---|
| `--color-background` | Ghost white `#fefffa` | Page background |
| `--color-surface` | `#f1f3ee` | Card and section fill |
| `--color-mist` | `#f1f3ee` | Card fill |
| `--color-mist-2` | `#f6f7f2` | Quieter fill, inside a card |
| `--color-line` | `#dde2e0` | Hairline |
| `--color-ink` | Navy `#092742` | Text |
| `--color-secondary` | `#33495e` | Secondary text |
| `--color-accent` | Neon pear `#d1e231` | Main buttons, health ring, logo dot |
| `--color-accent-dark` | `#bccd1c` | Accent hover |
| `--color-accent-soft` | `#f2f6d2` | Soft accent fill |
| `--color-accent-text` | Navy `#092742` | Links and accent text on light |
| `--color-about-accent` | Navy `#092742` | Text on the accent |
| `--color-success` | Green `#0b6b4c` | Success and rank 1 to 3 |
| `--color-notice` | Amber `#946200` | Warning and the middle rank |
| `--color-error` | Red `#a3241b` | Error, a bad rank, out of range |
| `--color-rank-low` | Orange `#c24e1c` | Rank pin for a rank between the middle and a bad one |
| `--color-chart` | Sky 600 `#3071a1` | Charts |
| `--color-chart-2` | Coral 500 `#e2664b` | Charts |
| `--color-navy-light` | `#1f4e78` | Link hover on light, chart glow |
| `--color-accent-light` | `#e4f07a` | Link hover on navy |
| `--focus-ring` | Navy on light, pear on navy | Focus outline. Navy surfaces set it to the pear |

Every neutral is navy or mist. Do not add a gray with another hue. Text and lines on light use the navy scale; fills use the mist scale.

| Token | Value |
|---|---|
| `--navy-100` | `#d5dde5` (secondary text on navy) |
| `--navy-200` | `#c5cdd1` (field border) |
| `--navy-250` | `#b8c3c9` |
| `--navy-300` | `#a9b7c5` (tertiary text on navy) |
| `--navy-400` | `#93a1ad` (strong line, placeholder) |
| `--navy-500` | `#7f8f9c` |
| `--navy-600` | `#5b6e80` (tertiary text on light) |
| `--navy-700` | `#4c6074` |
| `--navy-800` | `#33495e` |
| `--navy-850` | `#1d3a56` |
| `--mist-100` | `#f6f7f2` |
| `--mist-200` | `#f1f3ee` |
| `--mist-300` | `#eef0ea` |
| `--mist-400` | `#e6e9e2` |
| `--mist-500` | `#dde2e0` |

The app has one theme, so these values are fixed.

## Type

| Token | Value |
|---|---|
| `--font-text` | `var(--font-geist), Geist, system-ui, sans-serif` |
| `--font-number` | `var(--font-geist-mono), "Geist Mono", ui-monospace, monospace` |
| `--text-xs` | `12px` |
| `--text-sm` | `13px` |
| `--text-base` | `14px` |
| `--text-lg` | `16px` |
| `--text-2xl` | `20px` |
| `--text-3xl` | `28px`: a number on a card, and the short sentence of a navy card |
| `--text-4xl` | `48px`: the one number that a screen is about |
| `--text-title` | `32px` |
| `--text-title-small` | `26px`: the `h1` of a signed-in screen |
| `--text-display` | `clamp(40px, 3.9vw, 56px)`: the sign-in title |

These are all the sizes of the app. The only text under 12px is "20+" in the small pins of a dense grid. Code, `pre` and `kbd` use Geist Mono, which has a slashed zero. A paragraph that opens with a quote mark takes `hang-quote`, so the mark hangs outside the text edge. Selected text is pear with navy ink. Buttons stay on one line.

## Icons

Icons come from Lucide in three sizes. The stylesheet sets the line from the size, so the line looks equally thick in all of them, and a screen never passes `strokeWidth`. `src/ui/styles/icons.test.ts` checks both.

| Size | Line | Where |
|---|---|---|
| 16px | 2 | Beside text: buttons, links, labels, chips |
| 20px | 1.75 | In the menu, and alone in a square of a row |
| 24px | 1.5 | In an empty space, such as a missing photo |

The title of a section has no icon. The words already say what the section is.

## Space

| Token | Value |
|---|---|
| `--space-0-5` | `2px` |
| `--space-1` | `4px` |
| `--space-1-5` | `6px` |
| `--space-2` | `8px` |
| `--space-2-5` | `10px` |
| `--space-3` | `12px` |
| `--space-3-5` | `14px` |
| `--space-4` | `16px` |
| `--space-4-5` | `20px` |
| `--space-5` | `24px` |
| `--space-6` | `32px` |
| `--space-7` | `48px` |
| `--space-8` | `64px` |
| `--space-9` | `96px` |

"One value for each role" below says which one to use.

## Radius

| Token | Value | Use |
|---|---|---|
| `--radius-xs` | `6px` | Badges, small marks |
| `--radius-sm` | `8px` | Menu items, icon squares, focus outlines |
| `--radius-control` | `10px` | Buttons and fields |
| `--radius-tile` | `12px` | Tiles and inset blocks |
| `--radius-card` | `16px` | Cards and dialogs |
| `--radius-pill` | `999px` | Tags |

A corner is rounder on the outside: a card is 16px, a tile or an inset inside it 12px, and a button inside that 10px. Fields are `--control-height` (`44px`) tall. Buttons are `--control-height-small` (`36px`) tall with 13px text, and grow to 44px on phones. The only corners outside this scale are the 2, 3 and 4px ends of a bar or a mark.

## One value for each role

Pick a value by its role, never by eye. The same role looks the same on every screen, so a person learns it once.

| Role | Token | Value |
|---|---|---|
| Between two cards, and between the blocks of a page | `--gap-surface` | `16px` |
| Between two parts inside a card | `--space-4` | `16px` |
| Inside a card, a dialog block, a panel or a fold | `--pad-card` | `20px` |
| Inside a tile | `--pad-tile` | `16px` |
| Inside an inset or a notice | `--pad-inset` | `12px 16px` |
| Between the edge of `oml-hero` and the panel in it | `--space-3` | `12px` |
| Between two fields of a form, beside or below each other | `--space-3` | `12px` |
| Above and below a row of a list | `--space-3` | `12px` |
| Between buttons that belong together, and between a group of folds | `--space-2` | `8px` |
| Between an icon and its text (6px inside a button) | `--space-2` | `8px` |
| Between a heading and the line under it | `--space-1` | `4px` |

Things that belong together sit closer than things that do not. When a gap looks wrong, check which role it has before you pick another number.

## Lines

A line says one of three things.

| Line | What it says | How to write it |
|---|---|---|
| Solid, 1px | Two things are apart | `1px solid var(--oml-line)`. A control uses `--oml-line-2`, and `--oml-line-3` under the pointer |
| Solid ring, 2px, navy | This one is selected | `inset 0 0 0 2px var(--oml-ink)`, which moves nothing |
| Dashed, 1.5px | This place is empty and you can fill it, or a draft is not out yet | `1.5px dashed var(--oml-line-3)` |

A card has a shadow and no border. An inset has a border and no shadow. Nothing has both.

`src/ui/styles/roles.test.ts` reads every stylesheet and fails on a padding, gap, corner, line or shadow outside these tables. The message names the token to use.

## What a person can tell without reading

- **What can be pressed looks pressable.** A button has a fill or an outline in all three levels. A link in text has an underline. A row or a card that opens something shows an arrow or changes under the pointer.
- **A list to choose from has one arrow.** Every `select.oml-in` gets its arrow from the shared piece. Do not draw another.
- **What folds has one arrow.** Use `oml-fold`. The arrow comes after the name, or at the right end of a boxed row, and turns when it opens.
- **One setting that is on or off is a switch.** Use `oml-switch` on a checkbox or on a `role="switch"` button. It is green when it is on. Several items to pick from are checkboxes.
- **The header says what the screen is about.** The title is on the left. The business, the period and the actions are on the right.
- **Tabs between screens sit in their own row under the header line.** They never sit in the header.
- **One problem has one look.** A broken Google connection is an amber `oml-notice` with the button that fixes it. A screen that opens on a navy card says it in the panel of that card instead, as its next step.
- **The main button of a form comes first.** Cancel sits beside it, and a button that removes something sits alone at the right end.
- **The text of a table lines up with the title of its card.** `oml-t-scroll` takes care of it.
- **Every screen has the same width**, so the right edge never moves between two screens.

## Every action answers

A person who presses something must see at once that it was heard, and then what came of it. `src/ui/state/` holds the pieces, and the lint rule `local/answers` fails when a screen goes around them.

- **It is running.** `useWork` replaces `useTransition`, `useAnswer` replaces `useActionState`, and `ActionForm` with `PendingButton` replaces a form that calls an action. A busy button is disabled, has `aria-busy` and turns a ring.
- **A page is on its way.** Every link of `@/ui/app/link` moves a pear line along the top of the window until the page arrives. It covers a change of screen, of filter and of business.
- **No answer came.** When the connection drops or the server fails, the screen stays as it was, with what the person typed, and one message says to try again. Pass a second function to the `start` of `useWork` to undo what the screen already showed as done.
- **A page crashed.** `error.tsx` keeps the menu, says it in one sentence, and offers another try and the way home.
- **It worked, but out of sight.** Pass `said` to `ActionForm`, or call `say()` from `src/ui/state/signals.ts`, when the result is not on the part of the screen the person sees. An action that worked leaves the person where they were.

### The green button finishes the task

A person who presses only the green button must get to the end of the task. Walk it once that way before you hand over a screen.

- When a step is done, the green button becomes the next step. After the businesses are saved, "Save" becomes "See where you show up".
- A step that can be skipped is a white button. A post that can be scheduled has a green "Schedule" and a white "Approve".
- A report without a single number is "No numbers", never "Ready to share", and its green button reads the map.
- A button that sends is in the same form as the address it sends to, and does nothing more than it says. "Send now" does not start the monthly sending.
- `src/ui/state/next-step.test.ts` holds these rules.

## A person who can only look

A member of the team with the role of reader opens every screen and changes nothing. A button that the server would refuse is a trap, so it is not on their screen.

- Wrap a button or a form that writes in `WriterOnly` from `src/ui/app/writer.tsx`, or read `useCanWrite()` inside a component.
- When the whole tool is a form, pass `instead={<ViewOnlyNote />}`. The note says why the tool is missing and whom to ask.
- Keep what they can read: results, history, downloads and links to other screens. A link that says "Reply" says "See it" for them.
- A link to a screen that the role cannot open is a trap too: Connections, Team, Brand, Clients, Alerts and Credits. Wrap it in `OpenOnly` from `src/ui/app/opens.tsx`, with `instead={<AskManager />}` when the person needs that step, or read `useCanOpen()` and pick the next step that they can do. `src/ui/app/opens.test.tsx` finds a file that forgets it.
- The top bar says "View only" on every screen. `src/features/shell/view-only.test.tsx` renders the screens as a reader. Add yours there.

## With a keyboard, a screen reader or a big zoom

- The first press of Tab on every screen shows "Skip to the content". Without it, 47 presses stand between a person and the page.
- `scroll-padding` on `html` keeps the thing that has the focus out from under the top bar and the bottom tabs, and an anchor link stops below the bar. Do not add `scroll-margin-top` in a feature.
- What opens takes the focus, closes with Escape and gives the focus back. A `<dialog>` with `showModal()` does it alone.
- The name of a button starts with the words on it. Write `aria-label={`${t("edit")}: ${name}`}`, never a different sentence, so a person who speaks to the screen can say what they see.
- A table goes in `TableScroll`. The arrow keys reach it only when it scrolls.

## Shared pieces

Every signed-in screen is built from these classes. `src/ui/styles/oml.css` imports them from `src/ui/styles/oml/`, one file for each subject. Do not restyle them from a feature stylesheet; add a modifier there instead. A feature stylesheet may place a piece (flex, width, margin, grid cell) only through its own class on the same element, never by selecting the `oml-*` class. `src/ui/styles/design-system.test.ts` fails on a feature rule whose last compound names an `oml-*` class. It also fails when an app stylesheet gives its own class the look of a shared piece (a bordered, filled, padded box; a pear fill; an `*-empty`, `*-notice`, `*-table`, `*-field` or `*-button` class with its own look), and when a `data-*` hook value in the markup is Portuguese.

| Piece | Class |
|---|---|
| Page header | `PageHeader` (`oml-head`: title `oml-h1`, lede `oml-p`, actions; no eyebrow). `oml-head-top` keeps the title at the top when the actions are taller than the text |
| Card | `oml-card`; compact `oml-tile`; inset `oml-soft`. `oml-compact` tightens a card or an inset; `oml-flush` drops the card or tile padding when its sections bring their own; `oml-roomy` with `data-align="center"` is a centred card with wide padding (the printable review card); `oml-tile oml-action-bar` is a row of actions, `oml-sticky` pins it to the bottom; `oml-tile oml-choice` is a selectable option (radio or checkbox before it or inside it), `oml-choice-row` puts the box beside the text |
| Main button | `oml-btn` (small: `oml-sm`); a destructive confirm is `oml-btn oml-danger` |
| Secondary button | `oml-btn2` outlined for an action of its own, `oml-btn3` with a quiet fill for a minor one beside it; `oml-btn3 oml-wrap` wraps, left aligned |
| Switch | `oml-switch` on a checkbox or on a `role="switch"` button |
| Number | `oml-num` (28px); sizes `oml-num-s` (20px), `oml-num-xl` (48px) |
| Heading | `oml-h1`, `oml-h2` (`oml-h2-lg` is 20px), `oml-h3` |
| Tag and chip | `oml-tag`, `oml-chip`; tone with `data-tone` (`"ok"` and `"warn"` on tags, `"ok"`, `"warn"` and `"bad"` on chips); `oml-chip-m` sets 13px text |
| Table | `table.oml-t` inside `TableScroll` from `src/ui/app/table-scroll.tsx`, with a label. A table that does not fit scrolls in its own box, and the arrow keys reach it. Modifiers: `oml-t-rowhead` (row headers in body text), `oml-t-open` (no line under the last row), `oml-t-tabular` (tabular figures), `oml-t-fixed` (fixed layout), `oml-t-min-s/l/xl` (560, 760, 860px minimum width inside the scroller), `oml-t-stack` (rows become 2-column cards on phones, `oml-t-stack-3` for 3; cells label themselves with `data-label`) |
| Navy card | `oml-hero` with an `oml-hero-panel`: one number and the next step in the panel, and what explains it beside the panel. `oml-hero-wide` gives the panel more room, and `oml-hero-solo` has no panel. A white block inside it sets `--focus-ring` back to navy |
| Dialog head | `oml-dialog-head`: the title and the close button |
| Empty state | `oml-empty`: one sentence (`oml-p`) and the main action of the screen. A form inside it goes in `oml-form` |
| Disclosure | `details.oml-fold`; with a hairline above `oml-fold-line`; as a boxed row `oml-fold-box`; a stack of them in `oml-folds` |
| Rank pin | `oml-pin`, round and numbered; band color `oml-r1` to `oml-r4`; your own business `oml-you`; `oml-pin-label` holds a word instead of a number; `oml-pin-phone-s` shrinks a pin on a map on phones |
| Form field | `oml-lb`, `oml-in`, `oml-hint`. `oml-in` also sizes selects and the brand colour swatch; `oml-in-s` sets 13px text; a `fieldset.oml-lb` has no frame; `code.oml-in.oml-code` is a read-only value to copy (`oml-code-key` for a secret shown once) |
| Notice | `oml-notice`; tone with `data-tone="ok"`, `"warn"` or `"bad"`; a button in it moves to the right; `oml-inline` drops the fill. `oml-ok`, `oml-warn` and `oml-bad` only colour text |
| Dialog | `dialog.oml-dialog` |

## Shadow

| Token | Value |
|---|---|
| `--shadow` | `none` |

The signed-in pieces use five levels, declared at the top of `oml/page.css`. Each one starts with a 1px navy ring that takes the place of a border.

| Variable | Use |
|---|---|
| `--oml-shadow-sm` | Tiles and empty states |
| `--oml-shadow-card` | Cards |
| `--oml-shadow-hover` | A card or tile that is a link, under the pointer |
| `--oml-shadow-pop` | What opens over the page: dialogs, menus and the command palette |
| `--oml-shadow-pin` | A pin on a map, with a ring |

## Motion

| Token | Value |
|---|---|
| `--duration-short` | `150ms` |
| `--duration` | `200ms` |
| `--duration-long` | `200ms` |
| `--curve` | `cubic-bezier(0.22, 1, 0.36, 1)` |
| `--fade-out` | Eased stops for a mask or scrim that fades to nothing |

Signed-in screens fade up 8px when they open (`oml-fade-up`), bars grow from the left (`oml-bar-grow`) and dialogs and menus pop in (`oml-pop-in`). Each runs once, and `prefers-reduced-motion: reduce` turns them off.

The sign-in screens add one decorative effect: a scan runs once from the logo pin across the dot field and lights the two diamonds, and runs again when a sign-in code is sent. On devices with a mouse, dots near the pointer light up. Nothing loops, and `prefers-reduced-motion: reduce` turns all of it off.

Gradients that fade use eased stops (`--fade-out`, or several stops), never two linear stops. Full screens use `svh`. Shadows are tinted with navy, never black.

## Stacking

| Token | Value |
|---|---|
| `--z-base` | `0` |
| `--z-content` | `1` |
| `--z-floating` | `2` |
| `--z-nav` | `10` |
| `--z-popover` | `20` |
| `--z-modal` | `30` |

Modals, the open phone menu and the account and business menus sit at `--z-modal`; the phone tab bar sits at `--z-nav`.

Stylesheets read these tokens directly. The only aliases left are context colors that change inside one surface: `--cx-*` (declared on `.app` in `src/ui/styles/app.css` and re-pinned for the menu, settings cards and post cards in `app.css` and `oml/`). An alias declared once is folded into its token, and `src/ui/styles/design-system.test.ts` fails on one. Sign-in and the shared report have no alias layer.

## Home

`/app` is the dashboard of the open business, and `/app?view=all` lists every profile. It reads stored data only: opening it runs no paid read and no Google call. Before the first reading it may look up the address of the business once, to place the map. `src/features/home/dashboard.css` holds its layout.

- The heading greets the person by the hour, and the line below it says where the business stands.
- The map (`db-hero`) is the one navy card of the light work area. OpenStreetMap streets, darkened with a filter, fill the card, and the credit stays on it. The panel holds one number and one next step.
- The only pear button of the screen is in that panel: connect, add credits, run the first reading, schedule readings or open the rank grid, in that order.
- Before the first reading the pins are hollow and the price shows before the click. With one reading there is no change and no dates. With two or more the change and the dates show.
- A pin is green for 1 to 3, amber for 4 to 10, coral for 11 to 20 and dark coral past 20. The ring marks the business.
- The four cards show a number, its change and a small line. Without data a card says what fills it, never a zero.
- "After that" lists at most four things that wait, with a light button each.

"All profiles" (`src/features/home/all-profiles.tsx`) answers one question: which business to open first. `all-profiles.css` holds its layout, and the navy map of each card comes from `clients.css`.

- One card per profile and nothing else: the share of the map in the top 3, the rating, the health and one next step. The map and the name open the business.
- The next step is the first of these that applies: reply to reviews, run the first map reading, read the health, fix the field that costs the most points.
- "Needs you" marks a profile with a review without a reply or a health score under 50. Those come first, then the ones with a reading missing, then the weakest health.
- The only pear button is on the first card. A missing Google connection or an empty balance shows in one light row above the cards.
- Twelve cards at most. The rest, with search and sorting, is in Locations.

## Business profile

`/app/profile` shows what customers see on Google, and every field has its edit button beside it. `src/features/profile/board.css` holds its layout and `src/features/profile/board.ts` decides what it shows.

- Each field appears once. With the profile connected the value is the live one from Google, else the one of the last reading. Never show both.
- The navy card holds the street map and a white place card that reads like the one on Google Maps: cover photo, name, rating, address, phone and website, each with a pencil.
- The only pear button is the next step inside the place card: connect Google, link the profile, or fix the field that costs the most points.
- The hours are one bar for each day on one scale, from the first opening to the last closing. A reading without a connection knows only the number of days, so it shows no times.
- The photos are the ones of the Google profile. Without them, ten slots show how many of the ten recommended photos exist.
- A field nobody read says so and is never called missing. When nothing was read, one line in the place card says it and the cards below stay out.
- What another screen owns stays there: the score in Profile health, the edit history in Profile protection, the credits in the top bar.

## Services

`/app/services` answers one question: which services customers see on Google, and which are only in the app. `src/features/offers/services/services.css` holds its layout and `src/features/offers/services/model.ts` its rules.

- The navy card holds one number, how many services of the list are on Google, with one block per service. Beside it, the white card reads like the Services tab of the Google profile. A service that Google does not have is a dashed outline on the navy, and it opens its form.
- Without a Google connection nobody knows what is on the profile, so the number is the size of the list and no card shows a Google state.
- The only pear button is the next step, in this order: read from Google, connect or link the profile, send the missing ones, write a missing description, add a service.
- Each service is one light card. A missing description is a dashed amber button in the place of the text.
- "What may be missing" lists at most six ideas from stored data, with no paid read: services of the last profile reading, then the words people searched. A word that a service already covers stays out.
- The form counts the 300 characters that Google keeps. The price stays in the app.

## Account menu

The person's name at the foot of the navy menu opens it. `src/features/shell/account-menu.tsx` holds it.

- The button shows the photo or initials and the name. The email shows once, inside the open menu.
- The menu has one row per action: my account, settings (admins only), language and sign out.
- The language row shows the current language and opens the list in the same panel.
- Opened with the pointer, no row is marked. Opened with the keyboard, the first row takes the focus ring.

## Own credits

- `/app/purchase` on an install that counts credits (`OwnCredits` in `src/features/credits/own-credits.tsx`) shows the balance as its one large number. Below it, an administrator gets the command that adds credits, with a copy button for an install with Docker and one without, and how to stop counting credits. Everyone else reads whom to ask. Nothing on it sells, so it has no pear button.

## Credits of an openmapseo.com account

On an install with `BILLING=off` nothing has a price, except what runs on a connected openmapseo.com account. `src/features/hosted/` holds these pieces.

- The top bar shows the balance of that account, and opens `/app/purchase`, which has the balance and the way to buy more there.
- A price shows before the click. `<WhenBilling uses="data">` (or `"text"`, `"image"`) wraps it in a client component, and `spendsCredits("data")` answers the same on the server.
- When a read did not run because a price changed, a limit was reached or openmapseo.com did not answer, one `oml-notice` says so above every screen for 15 minutes. A connection that ended keeps its notice until an administrator connects again.

## Report a bug

`/app/report-bug` asks one question, what happened, and fills in the rest. `src/features/reports/bug-report/bug-report.css` holds its layout.

- The menu and the command palette open it with `?from=<screen>`, so the screen is already chosen. Without it the person picks one.
- The navy card shows the report as the team gets it, updated while the person types. The technical details are in that preview, not in a paragraph.
- The pear button sends. After that, the pear button goes back to the screen the person came from.
- What was expected and the steps stay folded.

## Admin account

Admins sign in with Google like everyone else. List their Google emails in `OPENMAPSEO_ADMINS`; there is no admin password and no reset script.

## Settings

`/app/settings` answers one question: which services this install runs on, and which one is missing. `src/features/settings/settings-screen.css` holds its layout.

- The navy card (`oml-hero`) counts the services that are on. A service that is on is a light card; one that is off is a dashed outline on the navy.
- The pear button turns on the first missing service: Google, ranking data, AI, then email. With everything on there is no pear button.
- Every form opens in a dialog. AI and email take their key there. Google and ranking data live in the server setup, so their dialog lists the steps and the lines to copy.
- An openmapseo.com account can run the ranking data and the AI instead of own keys. Its card, above "This install", shows the account, its credits, where to buy more and what runs on it. A service on it counts as on, and says `openmapseo.com` where an own key shows its provider.
- The dialog of that card connects the account. Once connected, it has one checkbox tile for each service, and each tile says what happens when it is off: the own key takes over, or it stops. The dialogs of ranking data and AI offer the account above the own key.
- Name, photo and people are not here. They live in My account and Team, and the card on the right links to them.

## Google rankings

`/app/rankings` answers one question: which page of Google the website is on. `src/features/organic-rank/rankings.css` holds its layout.

- The navy card holds one number, how many keywords are on the first page, and a ladder of the Google results. Each keyword sits on the step of its position, and a dashed pear line marks where the first page ends.
- The steps are 1 to 3, 4 to 10, 11 to 20, 21 to 50 and not found. They use the four rank colors, and every step also carries its name.
- The only pear button checks again. The form opens in a dialog, and before the first check it sits beside a guide to the steps.
- "Where to start" lists at most three keywords: the ones closest to the first page, the biggest drop and the ones Google does not show.
- A screen shows one country and device at a time. With more than one, a switch sits above the card.

## Citations

`/app/citations` answers one question: which directories show the same name, address and phone as the Google profile. `src/features/citations/citations.css` holds its layout.

- The navy card holds one number, how many directories match, with one block per directory under it. Beside it, the white card shows what every directory should say, and each directory sits on the lane of its state: all correct, to confirm, different and not found.
- The only pear button runs the check. Before the first check the same card lists the directories it looks at.
- "What to fix" says in words what is wrong in each listing, different details first.

## AI overview

`/app/ai-overview` answers one question: which AIs name the business. `src/features/ai-overview/ai-overview.css` holds its layout and `visibility.ts` the numbers.

- The navy card holds one number, how many AI answers name the business, and a board with a line per question and a column per AI. A green circle holds the place of the business in the answer, amber past the third place, an empty circle means the answer does not name it, and a dash means there was no AI answer.
- A circle opens the answer in a dialog, where the paragraph about the business is marked and the other AIs are one click away. The full text never sits on the screen.
- The only pear button checks again. The form and the schedule open in dialogs. Before the first check the form sits beside an empty board that follows what is typed.
- "Where to start" lists three steps: at most two from the answers (a question the business left, a question nobody names it for, a website no answer used), then general tips.
- The change compares each question and AI with its own previous answer.

## Site audit

`/app/site-audit` opens on a navy card (`oml-hero`) with one score on the left and the website as Google reads it on the right (`src/features/site-audit/site-preview.tsx`). Each of the six checks is a part of that drawing: the address bar, the loading line, the services, the map, the contact line and the hidden data. A gap is tinted, shows the points it gives back and links to its row in the list of fixes.

- The only pear button runs the six checks and then reads the pages of the site. Both are free.
- The points of the fixes add up to what is missing from 100 (`pointsBack` in `src/features/site-audit/analyze.ts`).
- "Pages of the site" draws one sheet per page, colored by its worst problem, and lists problems by kind, never by page. Five kinds show, and each one opens to say how to fix it and where. A problem that the list of fixes already names stays out.
- The screen shows no second score. The score of the page reading stays in the API.
- The switch above the card changes between "Local business" and "Online store" and shows the score of each. One check fills both. The store side reads at least three product pages when the site has them (`src/features/site-audit/shop.ts`) and draws one product: the path to it, its data for Google, its description, and shipping and returns. A business without an address opens on the store.
- Each side lists only its own page problems (`issuesIn` in `src/features/site-crawl/overview.ts`).
- The table of pages, the number of pages to read, the earlier readings and the explanation of the score stay closed under the cards.

## Profile health

`/app/health` opens on a navy card (`oml-hero`) with the score on the left and the profile as the reading found it on the right (`src/features/health/listing.tsx`). A gap in the profile is tinted, shows the points it gives back and links to its row in the list of fixes below.

- The pear button is the first fix. With nothing to fix, or before the first reading, it is the read button.
- Each fix goes to the screen that edits it, or to Google when the app cannot edit it. `FIX_PLACE` in `src/features/health/fixes.ts` holds that choice.
- A past reading shows the same screen without the fix buttons.

## Client reports

The app screen is `/app/reports`, one row per client for the month that just ended. Its styles are in `src/features/reports/list/report-list.css` (`rl-*`).

- The navy card says how many reports are ready, how many the clients opened and the one next step, with the only pear button of the screen. Beside it is a small preview of the report the next step is about.
- A row has two numbers, contacts and the share of the map in the top 3, then the state of the report, its link and **Send**. Everything else is in **Options**: what the client sees, the monthly sending, the password and the other months.
- Rows start with what needs the agency: a failed sending, a report not built, a report not shared.

The report is what the client opens at `/report/[token]`, as a PDF and in the email. `reportStory` in `src/features/reports/shared-report/report-story.ts` writes all three, so they never disagree. Its styles are in `src/features/reports/shared-report/story.css` (`cr-*`).

- It opens with one sentence about the result, then the map, the numbers, how customers reached the business, what happened in the month and the next steps. The details stay in a fold at the end.
- It uses words a business owner knows. ARP, ATRP and SoLV stay in the app.
- A number compares with the same thing measured before. The map only shows "Before" when the earlier reading covers the same area.
- A part without a reading is left out. The app tells the agency what is missing, the report does not.
- **Hide what to fix** leaves the next steps out of the page, the PDF and the email, also in reports already sent.

## Posts analysis

`/app/posts/analyze` answers one question: how many days since the last post. `src/features/post-analysis/post-analysis.css` holds its layout.

- With Google connected the screen reads the posts by itself. Without it, or for another business, the only pear button runs the reading. After a reading the pear button opens the writer in Posts.
- The navy card shows the last 26 weeks. A week is seven days and the last one ends today. A full dot is a post with a photo, a ring is one without, a dash is an empty week, and the dashed pear line is the goal of one post a week.
- Weeks older than a cut reading are left out, never drawn as empty.
- "What to do next" lists at most three steps. A post that Google refused comes first.
- The comparison uses the competitors of the last search in Competitors, and counts the posts of the last 30 days.

## My account

`/app/account` opens on a navy card (`oml-hero`): who is signed in on the left, and what the account uses on the right.

- With billing on, owners and managers see the credit balance, the credits spent per day in the last 30 days and the three reads that spent the most. A refund comes off the day of its charge. Everyone else, and every install without billing, sees what their role can do.
- The name turns into a field in place. Save is the only pear button, and it shows only while the name is being edited. Without a photo, the initials sit on the pear.
- The language and the email switch save on the click.
- "In this account" lists only the screens the role can open, each with its state.

## Posts

`/app/posts` answers one question: is there a post for each of the next four weeks. `src/features/posts/dashboard.css` holds its layout and `src/features/posts/overview.ts` its numbers.

- The navy card holds one number, how many of the four weeks have a post published or scheduled, and one column for each week. A draft shows in its week but does not count. An empty week is a dashed slot that opens the writer on that week.
- The only pear button is the next step, in this order: write the first post, connect Google, see what stopped, review the next draft, fill the empty weeks, write another.
- "Create with AI" holds one tile for each way to create. The tiles share the row, so a new way is one more tile.
- In the calendar the color is the status of the post: dashed for a draft, navy for scheduled, green for published, red for failed. The icon and tint of a picture without a photo are the type of the post.
- The month, the week, the day and the list are views of the same calendar, never shown twice. On phones the month shows a bar for each post and the list below it, and the whole day is one link to its day view, at least 44px wide.

## New screens (Open Map SEO, December 2026)

The screens rebuilt from the canvas use the pieces in `src/ui/styles/oml/`.

- Wrap the screen in `<div className="oml-page">`. It sets the ink, line and status variables for the light page.
- Cards: `oml-card`, `oml-tile`, `oml-soft`.
- The menu lists every screen, with none folded: Home and Locations on top without a label, then the named groups Information, Analysis, Research, Reports, Content, AI visibility and Settings.
- Buttons: `oml-btn` (lime, primary action), `oml-btn2` (light), `oml-btn3` (quiet fill). `oml-sm` makes them smaller.
- Fields: `oml-lb` (label), `oml-in` (input, select, textarea), `oml-hint`.
- Text: `oml-k`, `oml-h1`, `oml-h2`, `oml-h3`, `oml-p`, `oml-s`, `oml-num`, `oml-mono`.
- Other: `oml-chip`, `oml-tag`, `oml-seg` (44px tall, the height of a field, so both line up in a form), `oml-g2/g3/g4` (`oml-g-stack` makes `oml-g2` one column on phones), `oml-row`, `oml-col`, `oml-sp`, `oml-li`, `oml-bar`, `oml-pin` with `oml-r1..r4` and `oml-you`, `oml-fold` with `oml-fold-line` and `oml-fold-box`, `oml-t` in `oml-t-scroll` (table), `oml-av`, `oml-dialog`, `oml-notice`, `oml-ok`, `oml-warn`, `oml-bad`.
- Add the screen to `APP_ROUTES` in `src/ui/app/routes.ts`, so the top bar can name it. `src/ui/app/routes.test.ts` fails on a screen without a name.
- New menu routes: `/app/products`, `/app/services`, `/app/site-audit`, `/app/search-console`, `/app/reports`, `/app/ai-overview`, `/app/rankings`, `/app/report-bug`.

## Products

`/app/products` answers one question: which products are on the Google profile, and which one comes next. `src/features/offers/products/products.css` holds its layout and `overview.ts` its numbers.

- Google has no API for products. The screen prepares each one, a guide gives the photo and texts to copy, and the person marks it when it is on Google. The number counts those marks, never a reading.
- The navy card holds that number, the preview of one product and the line of the products still off Google. The ones with nothing missing come first, and a click on another one moves the preview and the next step to it.
- The only pear button is the next step of the product in the preview: add the photo, write the description or put it on Google. With everything on Google it adds another product.
- A product is ready with a photo and a description. A missing price shows but never holds it back.
- The products are photo cards, and rows with a small photo on phones. A click on a card edits it, with the same preview beside the form.
- A change to a product that is already on Google says that Google still shows the old version.

## Search Console

`/app/search-console` answers three questions in order: how many clicks Google Search brought, what to improve first, and which searches and pages they came through. `src/features/search-console/search-console.css` holds its layout, the navy card is `oml-hero`, and the figures and icons in it come from `rankings.css`.

- The navy card holds one number, the clicks of the last 28 days, and 12 weekly bars in three groups of 28 days. The pear group is the number in the panel and the sky group is what it is compared with.
- A website with no clicks yet shows how often it appeared in the same chart and lists.
- "Where to start" lists at most three searches: shown a lot with few clicks, just past the first page, and dropped three places or more. Each one links to its page.
- The two lists open with five lines and one number per line. The rest sits behind a button.
- Without numbers the same navy card says what is missing, with the only pear button of the screen, beside a drawing of what will show. The drawings carry no numbers.
