# ZeroConnection

Video streaming platform: customer apps (web + Android), an admin panel, and a Node.js API.

| Part | Folder | Status |
|---|---|---|
| Backend API (Node.js, TypeScript, Fastify, Postgres) | `apps/api` | Built and tested (68 automated tests) |
| Admin web panel (React, TypeScript, Vite) | `apps/admin` | Built and tested (56 tests + real-browser run) |
| Customer web app (React) | `apps/web` | Not started |
| Android app (React Native) | `apps/mobile` | Not started |

Designs live in Figma (customer + admin).

## Run the API locally

You need **Node.js 20+** and **PostgreSQL 14+**.

```bash
# 1. create the database
createdb zeroconnection            # or: psql -U postgres -c "create database zeroconnection"

# 2. install and configure
npm install
cp apps/api/.env.example apps/api/.env
#   then edit apps/api/.env : set DATABASE_URL, the three secrets (command is in the file),
#   ADMIN_EMAIL and a 12+ character ADMIN_PASSWORD

# 3. start (creates tables automatically, creates the owner admin on first start)
npm run api:dev
```

The API is at http://localhost:4000 . With `SMS_PROVIDER=console` the login OTP is printed in the terminal.

## Run the admin panel

With the API running (and `CORS_ORIGINS=http://localhost:5174` in `apps/api/.env`):

```bash
npm run admin:dev        # opens on http://localhost:5174
```

Sign in with the `ADMIN_EMAIL` / `ADMIN_PASSWORD` you put in `apps/api/.env`. To point the panel at a different API, copy `apps/admin/.env.example` to `apps/admin/.env`.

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
