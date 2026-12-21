# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security problem.

Report it privately through GitHub: on the repository page, go to **Security → Report a vulnerability**. Include the steps to reproduce, the impact you see and, if you have one, a suggested fix.

You will get an answer within 5 business days. We will tell you when a fix ships and credit you in the release notes unless you prefer otherwise.

## Scope

In scope: this repository's code, the Chrome extension in `extension/` and the default configuration in `.env.example`, `Dockerfile` and `docker-compose.yml`.

Out of scope: third-party services (Monid, DataForSEO, Stripe, Google, social networks), self-hosted installs with changed configuration, and reports that need physical access or a compromised device.

## Supported versions

Only the latest commit on `main` gets security fixes.

## For people who run their own install

- Set a long random `APP_SECRET`. It encrypts the tokens and keys saved in the database.
- Set `CRON_SECRET` before exposing `/api/cron/*`.
- Serve the app over HTTPS only.
- Keep backups on another disk, and test a restore.
