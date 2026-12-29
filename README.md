# RoktoSetu - Server (Blood Donation Platform API)

This is the **Express 5 + MongoDB REST API** for RoktoSetu, the blood donation platform. The Next.js 16 frontend lives in the companion repository [`red-hope-client`](https://github.com/Jafor07/red-hope-client).

- **Live API URL:** https://red-hope-server-pi.vercel.app
- **Client repository:** https://github.com/Jafor07/red-hope-client
- **Assignment:** Programming Hero Assignment 10 - Blood Donation Application (CAT_0002)

## Test Admin Account

Use this account only for assignment testing and demonstration:

- **Email:** `p7.admin.1798041482867@example.com`
- **Password:** `P7Admin123!`

The account has the `admin` role and can access All Users, All Donation Requests, dashboard statistics and role/status management.

Stripe test card: 4242 4242 4242 4242, any future expiry, any CVC.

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

## Key Features

- JWT authentication with Better Auth JWKS verification
- Role and active-account authorization
- Donation request CRUD and atomic donor acceptance
- Public request and active-donor search endpoints
- Admin user and role management
- Volunteer/admin request management and chart data
- Stripe Checkout verification and funding history
- Contact message storage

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

Copy `.env.example` to `.env`. **Never commit `.env`** - only `.env.example` with empty values is committed.

| Variable | Required | Notes |
| --- | --- | --- |
| `PORT` | No | Local port, default `5000` |
| `MONGODB_URI` | Yes | MongoDB Atlas connection string (same as client) |
| `DB_NAME` | Yes | Database name, default `roktosetu` (must match client) |
| `CLIENT_URL` | Yes | Exact client origin, e.g. `http://localhost:3000`; used for CORS and JWT issuer/audience/JWKS. No trailing slash. |
| `STRIPE_SECRET_KEY` | Yes, for funding | Stripe secret key in test mode (`sk_test_...`) |

`MONGODB_URI` and `DB_NAME` must match the client. In production, `CLIENT_URL` must equal the client's `BETTER_AUTH_URL` exactly.

## Deployment checklist

`vercel.json` routes every Express request to `server.js`, while `server.js` exports the app and only listens outside production.

1. Create a Vercel project for this repository.
2. Set `MONGODB_URI`, `DB_NAME`, `CLIENT_URL` and `STRIPE_SECRET_KEY` in Vercel.
3. Deploy with `CLIENT_URL=https://<client-domain>` and no trailing slash.
4. Verify `/api/health` returns `200` and `/api/donation-requests/public` returns public JSON.
5. Deploy the client after the server domain is known, then set the client's `NEXT_PUBLIC_API_URL` and `BETTER_AUTH_URL` to the exact production origins.
6. Add the MongoDB Atlas IP/network configuration used by the host and keep test-mode Stripe keys only.

Never put secrets in `vercel.json` or commit `.env` files.

## Project structure

```text
server.js                              # loads dotenv, starts HTTP server outside production, exports app
src/
  app.js                               # express app: cors, json, routes, 404 + error handler
  config/
    db.js                              # cached MongoDB connection + fundings unique index + donationRequests indexes
  lib/
    locations.js                       # validates Bangladesh district/upazila pairs from src/data/*.json
  data/
    districts.json                     # 64 districts (bangladesh-geocode, English names)
    upazilas.json                      # 497 upazilas, linked to districts by district_id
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
    donationRequest/
      route.js                         # /api/donation-requests endpoints (create, mine, :id, edit, delete, status)
      controller.js                    # HTTP handlers and status codes
      model.js                         # validation, ownership filters and donationRequests database access
    health/
      route.js                         # GET /api/health
      controller.js                    # reports database status without leaking secrets
tests/
  health.test.js                       # node:test smoke tests against the real app
  auth.test.js                         # 401 cases for /api/auth/me + guard unit tests
  contact.test.js                      # contact validation + live POST /api/contacts checks
  locations.test.js                    # district/upazila data checks
  donationRequest.test.js              # request validation, query parsing, 401 checks and live model/ownership tests
```

Feature modules include `auth`, `contact`, `user`, `funding`, `stats`, `donor`, `donationRequest`, and `health` under `src/module/`, each with modular route/controller/model files.

## API endpoints

Implemented endpoints:

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| GET | `/` | Public | Service name and running status |
| GET | `/api/health` | Public | Server + MongoDB connectivity status |
| GET | `/api/auth/me` | Logged in (Bearer JWT) | Returns `{ user: { id, name, email, role, status } }` for the token's owner, read fresh from MongoDB |
| POST | `/api/contacts` | Public | Saves `{ name, email, message }` in the `contacts` collection. Returns `201 { message, id }`, or `400 { message, errors }` with per-field messages |
| POST | `/api/donation-requests` | Active user | Creates a request from the whitelisted form fields. Returns `201 { message, request }` with `status: "pending"`, the requester taken from the token and empty donor fields |
| GET | `/api/donation-requests/mine` | Logged in | The caller's own requests, newest first: `{ data, total, page, totalPages }`. Query: `status` (`pending`, `inprogress`, `done`, `canceled`), `page` (from 1), `limit` (1–10, default 10) |
| GET | `/api/donation-requests/:id` | Logged in | Full request as `{ request }`; `400` for a malformed id, `404` when missing |
| PATCH | `/api/donation-requests/:id` | Owner or admin | Updates only the form fields and returns `{ message, request }`. Status, requester and donor fields can never be changed here |
| DELETE | `/api/donation-requests/:id` | Owner or admin | Deletes the request and returns `{ message, id }` |
| PATCH | `/api/donation-requests/:id/status` | Owner, volunteer or admin | Changes an `inprogress` request to `done` or `canceled` only. Any other body status → `400`; not in progress → `409`; `403` for a donor who is not the owner |
| GET | `/api/donation-requests/public` | Public | Returns pending donation requests only, with public-safe fields |
| GET | `/api/donation-requests` | Volunteer, admin | Returns all requests with status filtering and pagination |
| PATCH | `/api/donation-requests/:id/donate` | Active user, not requester | Atomically changes pending to in progress |
| GET | `/api/donors/search` | Public | Finds active donors by blood group, district and upazila |
| GET | `/api/users` | Admin | Lists users with status filtering and pagination |
| PATCH | `/api/users/:id/status` | Admin | Blocks or unblocks a different user |
| PATCH | `/api/users/:id/role` | Admin | Changes a different user's role |
| GET | `/api/stats` | Volunteer, admin | Returns live user, funding and request totals |
| GET | `/api/stats/chart` | Volunteer, admin | Returns daily, weekly or monthly donation-request chart data |
| GET | `/api/fundings` | Logged in | Returns verified community funding records |
| POST | `/api/fundings/checkout` | Logged in | Creates a Stripe Checkout session |
| POST | `/api/fundings/verify` | Logged in | Verifies an owned paid session and stores it once |

Contact validation (server-side, `src/module/contact/model.js`): name 2–80 characters (trimmed, inner whitespace collapsed), valid email up to 254 characters (trimmed and lower-cased), message 10–2000 characters (trimmed). Only those three fields and a server-set `createdAt` are stored; any other field in the body is ignored.

Donation request validation (server-side, `src/module/donationRequest/model.js`): `recipientName` 2–80, `hospitalName` 2–120, `address` 5–200, `message` 10–1000 (trimmed, inner whitespace collapsed on single-line fields), `bloodGroup` one of the eight groups, `recipientDistrict` + `recipientUpazila` must be a real pair from the local Bangladesh data, `donationDate` a real `YYYY-MM-DD` date between 2000 and 2100, `donationTime` a 24-hour `HH:mm` time. Body fields outside the nine form fields (for example `requesterId`, `status`, `donorId`, `role`) are ignored on create and edit. The requester is always `req.user` (id, name, email from the token + database), `status` is always `pending` on create, and `donorId/donorName/donorEmail` start as `null`.

How the JWT check works: the client calls `authClient.token()` (Better Auth JWT plugin) and sends `Authorization: Bearer <token>`. `verifyToken` checks the signature against `${CLIENT_URL}/api/auth/jwks` with issuer and audience equal to `CLIENT_URL`, rejects missing/malformed/expired/tampered tokens with `401`, then loads the user by `_id = new ObjectId(payload.sub)` from the `user` collection. Every protected route composes it with `requireRole(...)` and/or `requireActive` from `src/middleware/requireRole.js`.


Conventions: `/public` and `/mine` are declared before `/:id`; list endpoints accept `page` (10 per page) and return `{ data, total, page, totalPages }`; invalid body → `400`, missing/bad token → `401`, not allowed → `403`, missing → `404`, conflict/duplicate → `409`.

## Security notes

- JWT is verified against `${CLIENT_URL}/api/auth/jwks` with issuer and audience both equal to `CLIENT_URL`.
- After verification, the user document is loaded from MongoDB so blocked users and role changes take effect immediately.
- Ownership filters live inside the MongoDB query (edit/delete: `requesterId` for non-admins; status: `status: "inprogress"` plus `requesterId` for donors), so only the owner or an admin can edit/delete and only the owner, a volunteer or an admin can change an in-progress request's status. Donation acceptance will be a single conditional `updateOne` (`status: "pending"`, `requesterId: { $ne: userId }`), so two donors cannot take the same request.
- Request ids are checked with `isValidRequestId()` (exactly 24 hex characters) before `new ObjectId(id)`; any other value → `400`.
- Request emails (requester/donor) only appear on logged-in endpoints; public lists and public endpoints never include emails, passwords or whole user documents.
- Contact messages only store whitelisted fields (`name`, `email`, `message`, `createdAt`) and are length-checked before insert.
- Stripe verification checks `payment_status === "paid"`, metadata `userId`, and stores records keyed by `stripeSessionId` with a unique index.

## Git workflow

- Commit after each completed, tested milestone.
- No empty or padding commits.
- No force pushes.
