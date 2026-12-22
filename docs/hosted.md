# Hosted service settings

This page is for the hosted Open Map SEO service and for development. A self-hosted install runs with `BILLING=off` and needs none of it. Set these in the server environment; they are not in `.env.example`.

## Billing

Credit purchases go through Stripe:

```
STRIPE_MODE=""
STRIPE_SECRET_KEY=""
STRIPE_WEBHOOK_SECRET=""
STRIPE_FEE_PERCENT=""
```

- `STRIPE_MODE` empty or anything other than `live` accepts only `sk_test_` or `rk_test_` keys. `STRIPE_MODE=live` accepts only `sk_live_` or `rk_live_` keys (real charges) and refuses test keys.
- `STRIPE_SECRET_KEY` is the secret key for that mode. `npx tsx scripts/stripe-pacotes.mts` creates the approved credit packs in Stripe and skips the ones that already exist.
- `STRIPE_WEBHOOK_SECRET` is the `whsec_` of the endpoint `/api/stripe/webhook`. The webhook only credits events from the same mode, so use the live endpoint's secret in live mode.
- `CREDIT_DISCOUNT_PERCENT` and `CREDIT_DISCOUNT_UNTIL` (both listed in `.env.example`) run a time-limited discount on the credits of every paid read. The percent is a whole number from 1 to 90; the date is the last day, as `YYYY-MM-DD`, and is required: without a valid date there is no discount. The discount applies to the total of a read, rounds up to a whole credit, never brings a paid read below 1 credit, and ends at 12:00 UTC of the day after that date. Pack prices and pack sizes do not change. The pricing page, the paywall and every cost line in the app show the price in force and the date; a refund returns exactly what was debited.
- `STRIPE_FEE_PERCENT` adds a processing fee on top of each pack at checkout, as a whole percent from 0 to 30. Empty means no fee. When it is set, every place that shows a pack price (home, pricing, demo, the credits feature page, the terms, sign-up and `/activate`) shows the fee and the total, for example `US$ 7 + 8% processing fee = US$ 7.56 at checkout`. The text and the checkout use the same functions (`feePercent` and `checkoutTotalCents` in `src/features/billing/stripe/fee.ts`), so they cannot disagree.

### Webhook events

In the Stripe Dashboard, under Developers → Webhooks, the endpoint `APP_URL` + `/api/stripe/webhook` must send these events. Check the list in each mode, because test and live endpoints are separate. Any other event gets `200` and is ignored.

| Event | Why it matters |
|---|---|
| `checkout.session.completed` | Credits a pay-as-you-go purchase or an older credit pack when the card payment succeeds. For a monthly plan, it saves the subscription and the customer and credits the first invoice. |
| `checkout.session.async_payment_succeeded` | Credits a checkout paid with a delayed method, which completes later than the session. Without it, those buyers pay and get no credits. |
| `invoice.paid` | Credits every monthly renewal. Only this event credits renewals, so without it Stripe charges the plan every month and the account gets nothing. |
| `customer.subscription.created` | Saves the plan, its status and the period end as soon as the subscription exists. |
| `customer.subscription.updated` | Keeps the plan status current: `past_due` after a failed renewal, a plan change, or a cancellation set for the end of the period. |
| `customer.subscription.deleted` | Marks the plan as ended, so the app stops showing it as active. |
| `charge.refunded` | Takes back the refunded share of the purchase's credits (all of them on a full refund), only from what is still unused: the balance never goes below 0. Writes a `stripe_refund` row in the credit history. |
| `charge.dispute.created` | Takes back the unused credits of the disputed purchase (a `stripe_dispute` row) and holds the account: every paid run is refused until the dispute closes in the account's favour. |
| `charge.dispute.closed` | A dispute closed as `won` (or an inquiry closed as `warning_closed`) gives back what the dispute took, except the share that was refunded in the meantime (a `stripe_dispute_won` row), and lifts the hold. A `lost` dispute keeps both. |

Each event is applied once: a repeated delivery of the same event changes nothing. Refunds and disputes find the purchase through the charge's payment, so they only apply to purchases this app credited.

Stripe does not deliver events in order. Every refund and dispute event is stored with its amount, and the credits to take are worked out from all the stored amounts of that purchase, so the share taken back is the same in any order. When a refund or a dispute arrives before the purchase it belongs to is credited, or a won dispute arrives before its opening, the endpoint answers `503` with `purchase_pending` and Stripe delivers the event again later. A few `503` answers of this kind in the Stripe Dashboard are expected; one that keeps failing for days means the purchase itself was never credited. Payments that did not start in this app's checkout still get `200` and are ignored.

After a lost dispute the account stays held. To lift the hold on purpose, set that dispute's `status` to `released` in the `payment_disputes` table.

## First purchase

With billing on, an account opens with its first credit pack. Until then every `/app` route, the first-run steps under `/setup` and every server action send the person to `/activate`, which shows the packs, the fee and the checkout. Signing out, the account settings at `/activate/account` (name, the Google email read-only, deleting the account), the legal pages and the language choice stay reachable.

An account is open when one of these is true:

- it has a completed credit purchase;
- one of its users is listed in `OPENMAPSEO_ADMINS`;
- an admin gave it credits with `npm run credits:adjust -- --email ada@example.com --credits 50 --reason welcome`.

The rule is per account, so people invited into an open account are open too. The account API and MCP answer `402 payment_required` for a locked account, except `list_credit_packs`, `create_checkout` and `get_credits`. With `BILLING=off` no account is ever locked.

## Public service

```
# Public signup at /signup, with "Continue with Google" or a code sent by email. Empty: closed (only /setup creates the first
# account; the team joins by invite). Any other value, such as 1: anyone who proves an email, through Google or the emailed code, can create an account.
OPEN_SIGNUP=""

# Email key and sender address. What is saved in Settings → Email wins over these two.
# Empty key: nothing is sent and each message is saved in the outbox folder.
RESEND_API_KEY=""
EMAIL_FROM=""

# Public site domain (sitemap, robots, canonical link). Empty: uses APP_URL.
# Next writes NEXT_PUBLIC_* at build time. To change it only in the container, use APP_URL.
NEXT_PUBLIC_SITE_URL=""

# Error monitoring. Empty: server errors only go to the log (one JSON line on stderr).
# With a Sentry or GlitchTip project DSN, every error also goes there.
# Only the method, file route and message are sent; never cookies, headers or the query string.
SENTRY_DSN=""

# Telegram message to the operator after each credited Stripe purchase: amount, credits and pack only, never the buyer.
# Both empty: no message. The bot must be a member of the chat; the chat id of a group starts with -.
TELEGRAM_BOT_TOKEN=""
TELEGRAM_SALES_CHAT_ID=""

# Contact email shown on /privacy and /terms (the channel for data subjects under privacy laws).
# Empty: the pages say "whoever runs this install".
PRIVACY_EMAIL=""

# Paid searches per account every 24 hours (empty: 30). The same search on the same day is not charged again.
DATAFORSEO_KEYWORDS_DAILY_LIMIT=""
```

## Public repository

`PUBLIC_REPO_URL` is the public repository of the project, as an `https://` address. It is listed in `.env.example`, because a self-hosted install can show it too. The header icon, the announcement, the "Star on GitHub" button and the `git clone` command on the home page, the footer and `/docs/self-host` link to it. Empty or not `https://`: they link to `https://github.com/marcusbtc/openmapseo` (`PROJECT_REPO_URL` in `src/features/site/legal.ts`). Set it when you run a fork. `SOURCE_CODE_URL` falls back to the same address.

## Sign-in and sign-up

People sign up and sign in with "Continue with Google" or with a six-digit code sent to their email, through Better Auth. There is no password. Sign-in asks Google only for `openid email profile`; connecting a Business Profile is a separate Google authorization in `/app/connections`.

Needed:

- `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`, with `APP_URL` + `/api/auth/callback/google` among the authorized redirect URIs of that OAuth client.
- `BETTER_AUTH_SECRET`: 32+ random characters (`openssl rand -base64 32`). It signs the session cookie. Empty: derived from `APP_SECRET`. Changing it signs everyone out.
- `APP_URL`: the public address. It is the only trusted origin, and in production the session cookie is `Secure`, `HttpOnly` and `SameSite=Lax`.

Google must say the email is verified; otherwise the sign-in stops with a message. A Google email that matches an existing user signs in as that user, so accounts created before Google sign-in keep their data, team and keys. A new email creates a user and a new account owned by that person, in the language of the page; the person lands on `/activate` when billing is on (or back on the MCP consent screen when they came from an agent).

"Continue with email" appears on `/login` and `/signup` when email sending is set up (in development it is always there, and the messages go to the outbox folder). The person gets a six-digit code and types it on the same page. The code works once, within 10 minutes, and stops working after three wrong tries, also when the tries arrive at the same moment. Asking again replaces it: only the newest code works. The database keeps the code hashed with the sign-in secret. A new email creates nothing until the code is entered: only then do the user and the account exist, with the email confirmed. While sign-up is closed, an address with no account gets the same answers as one with an account and no email.

Limits, kept in memory and cleared on restart:

| Counted by | Asking for a code | Trying a code |
|---|---|---|
| network (an IPv4 address or an IPv6 /64) | 10 in 15 minutes, 40 in a day | 20 in 15 minutes, 60 in a day |
| mailbox (`+` aliases and Gmail dots count as one) | 3 in 15 minutes, 10 in a day | 10 in 15 minutes |
| new people on the whole server | 100 in an hour; existing people and Google are not affected | no limit of its own |

Together they allow at most 30 guesses a day against one mailbox (10 codes, three tries each), out of a million possible codes.

`OPEN_SIGNUP` decides whether a new email may create an account:

| Value | `/signup` | `/login` | New accounts |
|---|---|---|---|
| empty | goes to `/login` | "New accounts open soon" | none; the team joins by invite |
| any other value (`1`, `google`) | email, "Continue with Google" and the terms line | "Create an account" links to `/signup` | created by Google sign-in or by entering the emailed code |

An invite works even when sign-up is closed: the invited person opens the link and continues with the Google account of the invited email. A different Google email is refused. The first person on a new install (`/setup`) becomes the owner.

`/signup` and `/login` keep the language prefix (`/pt/signup`, `/es/login`), so the "Get started" buttons open them in the visitor's language.

Each pack on the public site links to `/signup?pack=<id>`. The pack id is kept in a cookie for a day, and `/activate` shows that pack as the main button.

The MCP sign-in (`/oauth/sign-in`) sends a signed-out person to `/signup` while sign-up is open and to `/login` when it is closed. After Google or the emailed code, the person goes back to `/oauth/authorize` and on to the consent screen (`/oauth/consent`).

## Email

1. Set `APP_URL` to the public address. The links in the emails start with it, and in production no link is written without it.
2. In [Resend](https://resend.com/domains), add the sender domain. A subdomain such as `mail.your-domain.com` keeps the reputation of the main domain apart.
3. In the DNS of the domain, add the records Resend lists on its **Records** tab, exactly as shown and with any proxy off: the DKIM record (`TXT`) and the SPF records (`TXT` and `MX`, or `CNAME`). A DMARC record (`TXT` at `_dmarc`, for example `v=DMARC1; p=none;`) is optional for Resend and helps codes reach the inbox. Wait until Resend shows the domain as verified: often 15 minutes, at most 72 hours.
4. In Resend, create an API key with the **Sending access** permission, limited to that domain.
5. As an install admin (`OPENMAPSEO_ADMINS`), open **Settings** (`/app/settings`), and under **System connections** open **Email**. Paste the key in **API key**, write the sender in **From**, for example `Open Map SEO <hello@mail.your-domain.com>`, and save. It works at once, with no restart. Or set `RESEND_API_KEY` and `EMAIL_FROM` on the server and restart the app; what is saved in Settings wins.
6. Open `/login` in a private window. The email field is there as soon as a key is set. Ask for a code with an address of your own and sign in with it.

Set the sender together with the key. With a key and no sender, the emails leave from `onboarding@resend.dev`, which Resend only delivers to the owner of the Resend account, so everyone else would see the email field and get an error.

The app sends sign-in codes, team invites, profile alerts, client reports and the purchase receipt, in the language the person is using (English, Portuguese or Spanish), each with plain text and HTML. The receipt goes to the account owner once per purchase when the payment webhook adds a credit pack: a repeated webhook event adds nothing and sends nothing, and a receipt that fails never fails the webhook.

Without `RESEND_API_KEY` (and with no key saved in Settings → Email) nothing leaves the server. Every message is written as one JSON file to `dados/outbox/`, or to the folder in `EMAIL_OUTBOX_DIR`, with the recipient, subject, text and HTML. The files can hold invite links and sign-in codes, so keep the folder private and empty it after testing.

## Development

```
# Only to test the OAuth callback on another address. Empty: uses APP_URL.
OAUTH_BASE_URL=""

# "0" removes Search Console (webmasters.readonly) from "Connect Google Business".
GOOGLE_SEARCH_CONSOLE=""

# Folder where Next.js writes the build, read by next.config.ts. Empty: .next.
APP_DIST=""
```
