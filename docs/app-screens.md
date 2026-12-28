# App screens

Each signed-in screen answers one question. This page says which question, where the numbers come from and which businesses they cover. When you change a screen, keep what does not answer its question out of it. `src/ui/app/screens.test.ts` fails when a screen has no row here or a row has no screen.

Coverage:

- **Open business**: the one in the address (`business=<id>`), shown in the picker of the screen and in the menu. Buttons, AI texts, charges and links use the same one. Each person has their own choice, and it changes nothing for anyone else. An address without a business opens the one the person chose last, or the main business of the account.
- **All businesses**: every active business the member can see.
- **Account**: the account, whatever business is open.
- **Any business**: a business you name on the screen, yours or not.
- **Server**: the whole installation.

"Saved" means the screen shows the last stored result and its date. "Live" means it asks the provider while the page opens.

## Overview

| Screen | Question it answers | Numbers come from | Covers |
| --- | --- | --- | --- |
| `/app` | How are my businesses doing, and what do I do next? | Saved health readings, grids and reviews | All businesses |
| `/app/locations` | Which business needs attention, how do I open it, and which one is the main one? | Saved health readings, grids and reviews | All businesses |

## Business profile

| Screen | Question it answers | Numbers come from | Covers |
| --- | --- | --- | --- |
| `/app/profile` | Is my Google profile right, which categories do the businesses that rank use, and how do I fix it? | Saved profile reading, saved grids, and Google when connected | Open business |
| `/app/profile-protection` | Is anyone changing my profiles? | Saved comparisons with the approved version | All businesses |
| `/app/profile-protection/[profileId]` | What changed on this profile, and is it back to normal? | Saved comparisons with the approved version | The business in the address |
| `/app/products` | Which products are on my Google profile, and which one comes next? | The list and photos you add here, and your own mark for what is on Google. Google has no API for products | Open business |
| `/app/services` | Which services do I offer, and are they on Google? | The list you type here, and Google when connected. The ideas come from the last profile reading and the saved search terms | Open business |
| `/app/categories` | None. It redirects to `/app/profile` | Nothing | Server |

## Prospecting

| Screen | Question it answers | Numbers come from | Covers |
| --- | --- | --- | --- |
| `/app/leads` | Which businesses near here need my service? | Saved DataForSEO search | Any business |
| `/app/pre-analysis` | What can I show this prospect? | Saved DataForSEO reading | Any business |

## Local visibility

| Screen | Question it answers | Numbers come from | Covers |
| --- | --- | --- | --- |
| `/app/insights` | How many people saw my profile, and what did they do? | Live Google Business Profile performance, up to the last day Google reported | Open business |
| `/app/grid` | Where on the map do I show up, and where do I not? | Saved DataForSEO grid | Open business |
| `/app/grid/scheduled` | Which grids run by themselves, and am I moving up? | The schedules you set and the last two runs of each | Open business |
| `/app/grid/scheduled/new` | What should this schedule measure, and what will it cost? | The price list and your choices | The business you pick |
| `/app/grid/scheduled/[id]` | What does this schedule measure, and what does it cost? | The saved schedule and the price list | The business of the schedule |
| `/app/competitors` | Who is ahead of me, and why? | Saved DataForSEO search | Open business |
| `/app/health` | What is wrong with my profile, and what do I fix first? | Saved profile reading | Open business |
| `/app/alerts` | Did someone change my profile, or did something drop? | Checks every 2 hours against Google, plus failures of scheduled grids and posts | All businesses |
| `/app/alerts/webhooks` | Are my alerts reaching my other tool? | The delivery log | Account |

## Reviews

| Screen | Question it answers | Numbers come from | Covers |
| --- | --- | --- | --- |
| `/app/reviews` | Which reviews of this business still need a reply? | Saved reviews | Open business |
| `/app/reviews/all` | Which reviews of all my businesses still need a reply, and which profiles answer on their own? | Saved reviews and the auto reply setting | All businesses |
| `/app/reviews/queue` | Which reply drafts can I approve? | Saved drafts | Open business |
| `/app/reviews/themes` | What do customers praise and complain about? | AI reading of the saved reviews | Open business |
| `/app/reviews/analyze` | How is this business doing on reviews over time? | Saved DataForSEO analysis | Open business, or any business you pick |
| `/app/review-card` | Can I print a card that asks for a review? | The place in the address | Open business, or any business you pick |

## Website

| Screen | Question it answers | Numbers come from | Covers |
| --- | --- | --- | --- |
| `/app/keywords` | What do people type to find a business like mine? | Saved DataForSEO search volumes | The city and service you type |
| `/app/questions` | What do people ask Google about this subject, and what do they want? | Saved DataForSEO search. The intent comes from what Google shows on the page: ads, products, a map, direct answers and the titles of the first pages | Any subject |
| `/app/keyword-lists` | Which keywords do I follow for this client? | The lists you save, with volumes from DataForSEO | Open business |
| `/app/rankings` | Where does my website rank in Google's organic results? | Saved DataForSEO results | Open business |
| `/app/site-audit` | What is broken on my website? | Pages the server reads, and PageSpeed. The score covers the six checks against the Google profile, and a second score covers the product pages of an online store. The pages of the site are counted apart, by the worst problem of each one | Open business |
| `/app/citations` | Are my name, address and phone the same everywhere? | Saved DataForSEO check | Open business |
| `/app/domain` | How strong is this website, and who links to it? | Saved DataForSEO analysis | Any website |
| `/app/search-console` | Which searches bring people to my website? | Live Google Search Console | Open business |

## Clients

| Screen | Question it answers | Numbers come from | Covers |
| --- | --- | --- | --- |
| `/app/reports` | Which client still needs last month's report, and which one opened it? | Saved reports and schedules | All businesses |
| `/app/clients` | Which clients have a panel, and what is its link? | The panels you create | Account |

## Content

| Screen | Question it answers | Numbers come from | Covers |
| --- | --- | --- | --- |
| `/app/posts` | What goes out this month? | The calendar you fill, and the publishing log | Open business |
| `/app/posts/analyze` | How often does this business post, and what comes next? | Posts of the connected Google profile, read live. Without a connection, and for other businesses, the saved DataForSEO analysis | Open business, or any business you pick |

## AI answers

| Screen | Question it answers | Numbers come from | Covers |
| --- | --- | --- | --- |
| `/app/ai-overview` | Do Google's AI answers and the AI assistants name my business? | Saved DataForSEO checks | Open business |
| `/app/ai-overview/grid` | From which parts of town do AI answers name my business? | Saved DataForSEO checks | Open business |
| `/app/ai-overview/prompts` | Which questions should I follow? | AI suggestions, and the ones you keep | Open business |

## Account

| Screen | Question it answers | Numbers come from | Covers |
| --- | --- | --- | --- |
| `/app/connections` | Is my Google account connected, and who else can read my data? | Saved connection, API keys and agents | Account |
| `/app/connections/businesses` | Which Google businesses do I bring in? | Live Google Business Profile | Account |
| `/app/team` | Who has access, and to what? | Members and invitations | Account |
| `/app/brand` | How does my logo look on client reports, and which clients have their own brand? | The brands you save | Account |
| `/app/brand/profile` | What logo, colors and image style does this client use? | The brand you save | Open business |
| `/app/account` | How do I change my name, photo and notices? | Your user | You |
| `/app/extension` | How do I install and use the browser extension? | Nothing | You |
| `/app/purchase` | How do I get more credits? | The credit balance. An administrator also sees the command that adds credits. With `BILLING=off` it says nothing is charged, or shows the credits of the connected openmapseo.com account and where to buy more | Account |
| `/app/credits` | Where did my credits go? | The credit ledger. What runs on an openmapseo.com account is listed there, and the screen links to it | Account |
| `/app/report-bug` | How do I tell someone this broke? | Nothing. The menu link carries the screen you were on | You |

## Server and helpers

| Screen | Question it answers | Numbers come from | Covers |
| --- | --- | --- | --- |
| `/app/settings` | Which services does this install run on, and which one is missing? | Saved settings, environment and the connected openmapseo.com account | Server, administrators only |
| `/app/account/configuracoes` | None. It redirects to `/app/settings` | Nothing | Server |
| `/app/[...missing]` | None. It shows the not found page inside the app | Nothing | You |
