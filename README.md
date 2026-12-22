# ZeroConnection

Video streaming platform: customer apps (web + Android), an admin panel, and a Node.js API.

| Part | Folder | Status |
|---|---|---|
| Backend API (Node.js, TypeScript, Fastify, Postgres) | `apps/api` | Built and tested (68 automated tests) |
| Admin web panel (React, TypeScript, Vite) | `apps/admin` | Built and tested (58 tests + real-browser run) |
| Customer web app (React, TypeScript, Vite, mobile responsive) | `apps/web` | Built and tested (18 tests + real-browser run at phone, tablet and desktop sizes) |
| Shared logo and icons | `packages/ui` | Used by both web apps |
| Customer web app (React) | `apps/web` | Not started |
| Android app (React Native) | `apps/mobile` | Not started |

Designs live in Figma (customer + admin).

## Quick start on Windows

You need **Node.js 20.6 or newer** and **PostgreSQL** installed (you will need the password you chose for the `postgres` user).

1. Double-click **`setup.bat`**. It installs the packages, asks for your PostgreSQL password, creates the database and shows your admin email and password.
2. Double-click **`start.bat`**. It starts the API, the website (http://localhost:5173) and the admin panel (http://localhost:5174) and opens both. The login code (OTP) appears in the API window while SMS is in test mode.

Close the two black windows to stop everything.

## Run the API manually (Mac / Linux / developers)

```bash
npm install
node scripts/setup.mjs      # creates the database and apps/api/.env with fresh secrets
npm run api:dev             # API on http://localhost:4000 (reads apps/api/.env)
```

With `SMS_PROVIDER=console` the login OTP is printed in the API window.

## Run on a Mac (macOS 12 Monterey or newer)

1. Install **Node.js 20**: download the macOS `.pkg` from https://nodejs.org/dist/latest-v20.x/ and open it.
2. Install **Postgres.app** (PostgreSQL 16): https://postgresapp.com/downloads.html . Move it to Applications, open it, click **Initialize**.
3. Open **Terminal** and run:
   ```
   git clone https://github.com/swarooplal/zeroconnection
   cd zeroconnection
   bash setup.command
   bash start.command
   ```
   `setup.command` asks for the PostgreSQL user (press Enter to accept your Mac user name) and a password (press Enter if you never set one). It prints the admin password once.

## Run the customer website

```
npm run web:dev          # opens on http://localhost:5173
npm run web:test
npm run web:build
```

Sign in with a mobile number; in test mode the code is printed in the API console. With no Razorpay keys the checkout shows a "Complete test payment" button; with test keys set in `apps/api/.env` it opens the real Razorpay window.

## Run the admin panel

With the API running:

```bash
npm run admin:dev        # opens on http://localhost:5174
```

Sign in with the admin email and password that `setup` printed (also saved in `apps/api/.env`). To point the panel at a different API, copy `apps/admin/.env.example` to `apps/admin/.env`.

Roles: **owner** can do everything; **editor** manages videos, photos and BTS; **support** manages users and subscriptions and can delete comments. Admin sessions last 30 minutes, then you sign in again.

## Run the tests

```bash
export TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432   # a Postgres user that can create databases
npm run api:typecheck
npm run api:test
npm run admin:test
```

Each test file creates its own throwaway database and deletes it afterwards.

## How the important rules are enforced (server side)

- **One device at a time**: a unique database index allows only one live session per user; a new login revokes the old one, whose next request gets `logged_in_elsewhere`.
- **Paid content**: the server decides. Playback returns a signed, expiring link only if the plan (A videos, B + photos, C + BTS) or an individual purchase allows it. Locked photos never include an image URL.
- **Payments**: the amount always comes from the database. Access is granted only after a verified Razorpay signature (checkout confirmation or signed webhook), exactly once even if both arrive.
- **OTP**: 6 digits, stored hashed, 5-minute expiry, 5 wrong tries locks it, request cooldown and cap.
- **Tokens**: 15-minute access tokens; refresh tokens rotate on every use and replaying an old one revokes the session.
- **Blocking a user** ends their session immediately.

## Not done yet / needs your accounts

- Real SMS (MSG91), Google sign-in and Razorpay were tested only with stand-ins. Add your keys in `.env` and test with Razorpay **test mode** before any real money.
- Admin two-step login (code on login) is not built yet; admin login currently uses password + lockout + roles + audit log.
- Video is stored on local disk behind signed links. For launch, move to cloud storage + CDN (or Mux/Cloudflare Stream) and consider DRM.
- Apple/Google require their own in-app purchase for digital subscriptions in store apps; check current rules before launching the mobile app.
