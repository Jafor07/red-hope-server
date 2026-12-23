# RoktoSetu — Server (Blood Donation Platform API)

This is the **Express 5 + MongoDB REST API** for RoktoSetu, the blood donation platform. The Next.js 16 frontend lives in the companion repository [`red-hope-client`](https://github.com/Jafor07/red-hope-client).

- **Live API URL:** _to be added after deployment (Phase 11)_
- **Client repository:** https://github.com/Jafor07/red-hope-client
- **Assignment:** Programming Hero Assignment 10 — Blood Donation Application (CAT_0002)

## Purpose

The API owns all business rules and security decisions for RoktoSetu:

- verify Better Auth JWTs using the client's public JWKS endpoint (`jose`),
- load the user's **role and status from MongoDB** on every request (never from the browser),
- let active users create donation requests and accept requests atomically (a request can be accepted only once, never by its own requester),
- let owners/admins edit and delete requests; owners/volunteers/admins move `inprogress` requests to `done` or `canceled`,
- let admins manage users (block/unblock, promote to volunteer/admin) with self-protection rules,
- provide public pending request listing, donor search, admin/volunteer stats and charts,
- create Stripe Checkout sessions (test mode) and verify payments idempotently,
- store contact messages.

## Status

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Setup: Express 5 scaffold, modular folders, DB connection layer, health check, env template | ✅ Done |
| 2 | JWT verification middleware (JWKS), role/active guards | ✅ Done |
| 3 | Contact form endpoint (`POST /api/contacts`) | ✅ Done |
| 5 | Donation request module | ⏳ Planned |
| 6 | Public pending list + atomic donate | ⏳ Planned |
| 7 | Users, stats, charts | ⏳ Planned |
| 8 | Donor search endpoint | ⏳ Planned |
| 9 | Stripe Checkout + verify + funding history | ⏳ Planned |
| 11 | Production deployment checks | ⏳ Planned |

## Tech stack and npm packages

- **Runtime:** Node.js 22 or 24 LTS, JavaScript only (ESM, `"type": "module"`)
- **Framework:** Express 5

| Package | Why it is used |
| --- | --- |
| `express` (v5) | HTTP server, routing, async error handling |
| `mongodb` (v7) | MongoDB Atlas driver (also used by the client's Better Auth adapter) |
| `cors` | Allow only the configured `CLIENT_URL` origin |
| `dotenv` | Load `.env` locally; production uses host env vars |
| `jose` | Verify Better Auth JWT via remote JWKS (`createRemoteJWKSet`, `jwtVerify`) |
| `stripe` | Stripe Checkout sessions and payment verification (test mode) |

## Getting started (Windows 11 / PowerShell)

Requirements: Node.js 22 or 24 LTS and npm.

```powershell
git clone https://github.com/Jafor07/red-hope-server.git
cd red-hope-server
npm install
Copy-Item .env.example .env
# open .env and fill in the values (see below)
npm run dev
```

- API root: http://localhost:5000/
- Health check: http://localhost:5000/api/health
- Automated tests: `npm test`

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start with auto-reload (`node --watch server.js`) |
| `npm start` | Start the API (`node server.js`) |
| `npm test` | Run the `node:test` smoke tests |

## Environment variables

Copy `.env.example` to `.env`. **Never commit `.env`** — only `.env.example` with empty values is committed.

| Variable | Required | Notes |
| --- | --- | --- |
| `PORT` | No | Local port, default `5000` |
| `MONGODB_URI` | Yes | MongoDB Atlas connection string (same as client) |
| `DB_NAME` | Yes | Database name, default `roktosetu` (must match client) |
| `CLIENT_URL` | Yes | Exact client origin, e.g. `http://localhost:3000`; used for CORS and JWT issuer/audience/JWKS. No trailing slash. |
| `STRIPE_SECRET_KEY` | Phase 9 | Stripe secret key in test mode (`sk_test_...`) |

`MONGODB_URI` and `DB_NAME` must match the client. In production, `CLIENT_URL` must equal the client's `BETTER_AUTH_URL` exactly.

## Project structure

```text
server.js                              # loads dotenv, starts HTTP server outside production, exports app
src/
  app.js                               # express app: cors, json, routes, 404 + error handler
  config/
    db.js                              # cached MongoDB connection + unique funding index
  middleware/
    databaseMiddleware.js              # attaches req.db for database-backed routes
    errorHandler.js                    # 404 handler + single error handler
    verifyToken.js                     # verifies Better Auth JWT (JWKS) and loads req.user from MongoDB
    requireRole.js                     # requireRole(...roles) and requireActive guards
  module/
    auth/
      route.js                         # GET /api/auth/me (verifyToken)
      controller.js                    # returns the verified user
    contact/
      route.js                         # POST /api/contacts (public)
      controller.js                    # validates and saves a contact message
      model.js                         # contacts collection: validation + insert
    health/
      route.js                         # GET /api/health
      controller.js                    # reports database status without leaking secrets
tests/
  health.test.js                       # node:test smoke tests against the real app
  auth.test.js                         # 401 cases for /api/auth/me + guard unit tests
  contact.test.js                      # contact validation + live POST /api/contacts checks
```

Later phases add modules `user`, `donationRequest`, `funding`, `stats` (each with `route.js`, `controller.js`, `model.js`).

## API endpoints

Implemented in Phases 1–3:

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| GET | `/` | Public | Service name and running status |
| GET | `/api/health` | Public | Server + MongoDB connectivity status |
| GET | `/api/auth/me` | Logged in (Bearer JWT) | Returns `{ user: { id, name, email, role, status } }` for the token's owner, read fresh from MongoDB |
| POST | `/api/contacts` | Public | Saves `{ name, email, message }` in the `contacts` collection. Returns `201 { message, id }`, or `400 { message, errors }` with per-field messages |

Contact validation (server-side, `src/module/contact/model.js`): name 2–80 characters (trimmed, inner whitespace collapsed), valid email up to 254 characters (trimmed and lower-cased), message 10–2000 characters (trimmed). Only those three fields and a server-set `createdAt` are stored; any other field in the body is ignored.

How the JWT check works: the client calls `authClient.token()` (Better Auth JWT plugin) and sends `Authorization: Bearer <token>`. `verifyToken` checks the signature against `${CLIENT_URL}/api/auth/jwks` with issuer and audience equal to `CLIENT_URL`, rejects missing/malformed/expired/tampered tokens with `401`, then loads the user by `_id = new ObjectId(payload.sub)` from the `user` collection. Every protected route composes it with `requireRole(...)` and/or `requireActive` from `src/middleware/requireRole.js`.

Planned endpoints (per the build guide):

| Method | Endpoint | Access |
| --- | --- | --- |
| GET | `/api/donation-requests/public` | Public (pending only) |
| GET | `/api/donation-requests/mine` | Logged in |
| GET | `/api/donation-requests/:id` | Logged in |
| POST | `/api/donation-requests` | Active user |
| PATCH / DELETE | `/api/donation-requests/:id` | Owner or admin |
| PATCH | `/api/donation-requests/:id/donate` | Active user, not the requester |
| PATCH | `/api/donation-requests/:id/status` | Owner, volunteer or admin |
| GET | `/api/donation-requests` | Volunteer, admin |
| GET | `/api/donors/search` | Public (active donors, no private data) |
| GET | `/api/users`, PATCH `/api/users/:id/status`, PATCH `/api/users/:id/role` | Admin |
| GET | `/api/stats`, `/api/stats/chart` | Volunteer, admin |
| GET | `/api/fundings` | Logged in |
| POST | `/api/fundings/checkout`, `/api/fundings/verify` | Logged in |

Conventions: `/public` and `/mine` are declared before `/:id`; list endpoints accept `page` (10 per page) and return `{ data, total, page, totalPages }`; invalid body → `400`, missing/bad token → `401`, not allowed → `403`, missing → `404`, conflict/duplicate → `409`.

## Security notes

- JWT is verified against `${CLIENT_URL}/api/auth/jwks` with issuer and audience both equal to `CLIENT_URL`.
- After verification, the user document is loaded from MongoDB so blocked users and role changes take effect immediately.
- Ownership filters live inside the MongoDB query; donation acceptance is a single conditional `updateOne` (`status: "pending"`, `requesterId: { $ne: userId }`), so two donors cannot take the same request.
- MongoDB `ObjectId.isValid()` is checked before using an id.
- Public responses never include emails, passwords or whole user documents.
- Contact messages only store whitelisted fields (`name`, `email`, `message`, `createdAt`) and are length-checked before insert.
- Stripe verification checks `payment_status === "paid"`, metadata `userId`, and stores records keyed by `stripeSessionId` with a unique index.

## Git workflow

- Server repository (`red-hope-server`): target 17 meaningful commits (minimum required: 12).
- Commit after each completed, tested milestone. No empty or padding commits, no force pushes.
