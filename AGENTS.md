# Agent notes — RoktoSetu server

Read the assignment brief (`Assignment-10_CAT_0002.pdf`) and the build guide before changing code.

## Rules

- JavaScript only (ESM). No TypeScript.
- Express 5, MongoDB Atlas, modular pattern: each feature module has `route.js`, `controller.js`, `model.js` under `src/module/<name>/`.
- Ask for keys; never invent them. Never print or commit secrets. `.env.example` has empty values; `.env*` is gitignored (except `.env.example`).
- Validate everything on the server. Never trust a role, status, user id, name, ownership or amount sent by the browser.
- Never claim something works unless it was run. No fake success messages.
- Commit only after a completed, tested milestone with a descriptive message. No empty or padding commits, no force pushes.
- Explain in beginner-friendly language. Use Windows 11 / PowerShell-friendly commands.

## Auth and permissions

- `verifyToken` (Phase 2): read `Authorization: Bearer <token>`, verify with `jose` `createRemoteJWKSet(new URL(`${CLIENT_URL}/api/auth/jwks`))` and `jwtVerify(token, jwks, { issuer: CLIENT_URL, audience: CLIENT_URL })`. Then load the user from the `user` collection by `payload.sub`; `req.user = { id, name, email, role, status }`. 401 for missing/bad token or missing user.
- `requireRole(...roles)` → 403 if role is not allowed. `requireActive` → 403 for blocked users.
- Role permissions:
  - Public: `GET /donation-requests/public`, `GET /donors/search`, `POST /contacts`.
  - Logged in: `GET /donation-requests/mine`, `GET /donation-requests/:id`, funding routes.
  - Active user (any role): `POST /donation-requests`, `PATCH /donation-requests/:id/donate`.
  - Owner or admin: `PATCH` / `DELETE /donation-requests/:id`.
  - Owner, volunteer or admin: `PATCH /donation-requests/:id/status` (only from `inprogress` to `done` or `canceled`).
  - Volunteer or admin: `GET /donation-requests`, `GET /stats`, `GET /stats/chart?range=daily|weekly|monthly`.
  - Admin: `GET /users`, `PATCH /users/:id/status`, `PATCH /users/:id/role`.
- Status flow: `pending` → `inprogress` (only through donate) → `done` or `canceled`. Nothing else.
- Ownership/state rules go inside the database filter, not in if-statements after reading:
  - Donate: `updateOne({ _id, status: "pending", requesterId: { $ne: req.user.id } }, { $set: { status: "inprogress", donorId, donorName, donorEmail, updatedAt } })`; no `modifiedCount` → 409.
  - Edit/delete: `filter = { _id }`; if role is not admin, add `requesterId: req.user.id`.
  - Status update: `{ _id, status: "inprogress" }`; for donors add `requesterId: req.user.id`.
- Self-protection: an admin cannot block themselves or change their own role.
- On create/edit copy only whitelisted form fields from `req.body`; the server sets requester, status and donor fields. Status is always `pending` on create.
- Check `ObjectId.isValid(id)` → 400. Use 400 bad input, 401 no/bad token, 403 not allowed, 404 not found, 409 already taken.

## API conventions

- Declare `/public` and `/mine` before `/:id`.
- Lists take `page` (and `status` where needed), 10 per page, return `{ data, total, page, totalPages }`.
- Public responses never include emails, passwords or whole user documents.
- Chart data groups `createdAt` with `$dateToString` using `timezone: "Asia/Dhaka"`.
- Funding: integer amount 100–100000 BDT; Stripe Checkout `mode: "payment"`, currency `bdt`, `metadata.userId`; verify with `stripe.checkout.sessions.retrieve(sessionId)`, require `payment_status === "paid"` and `metadata.userId === req.user.id`; upsert by `stripeSessionId` with `$setOnInsert`.
- Stripe success URL: `${CLIENT_URL}/funding/success?session_id={CHECKOUT_SESSION_ID}`, cancel URL `${CLIENT_URL}/funding`.

## Runtime notes

- `server.js` imports `dotenv/config` first, listens only when `NODE_ENV !== "production"` (Vercel imports the default export).
- `src/config/db.js` caches the connection promise and creates the unique index on `fundings.stripeSessionId` plus `donationRequests` indexes (`requesterId + createdAt`, `status + createdAt`). `getDB()` returns the shared database handle with indexes ensured; `closeDB()` closes the client and resets cached state (used by tests).
- CORS origin is `process.env.CLIENT_URL` (must match the client `BETTER_AUTH_URL` exactly, no trailing slash).
- `GET /api/auth/me` is mounted at `/api/auth` (verifyToken) as the live JWT check endpoint.
- Contact module (Phase 3): `POST /api/contacts` is public, uses `databaseMiddleware`, validates with `validateContactInput()` (name 2–80, email ≤254 and pattern-checked, message 10–2000; extra body fields ignored) and inserts only `{ name, email, message, createdAt }` into the `contacts` collection. Tests cover validation, a live insert (cleaned up after) and the over-length rejection.
- Donation request module (Phase 5), mounted at `/api/donation-requests`:
  - `route.js` order: `GET /mine`, `POST /`, `GET /:id`, `PATCH /:id`, `DELETE /:id`, `PATCH /:id/status`. `POST /` composes `verifyToken → requireActive → databaseMiddleware` (blocked accounts get 403); the rest use `verifyToken → databaseMiddleware` (edit/delete/status are not blocked for blocked accounts per the guide, only create/donate are).
  - `model.js`: `pickFormFields` whitelists the 9 form fields; `validateRequestInput` returns `{ errors, value }` (district/upazila checked together against `src/lib/locations.js` which reads `src/data/districts.json` + `upazilas.json`; dates are real calendar dates 2000–2100, no past-date rejection so older requests stay editable; time is 24h HH:mm); `parseListQuery` validates `page`/`limit` (1–10, default 10)/`status` and the list returns `{ data, total, page, totalPages }` sorted `createdAt desc, _id desc`; `serializeRequest` maps `_id → id` and dates to ISO strings.
  - `requesterId`/`donorId` are stored as strings (the Better Auth user id from `req.user.id`), matching the guide's `requesterId: { $ne: req.user.id }` donate filter.
  - `editRequest` / `deleteRequest` put the ownership condition in the filter (`requesterId: user.id` unless admin) and on a miss read the doc once to answer 403 (exists, not owner) vs 404 (missing). `changeRequestStatus` filters `{ _id, status: "inprogress" }` plus `requesterId` for donors only; staff can change any request; outcomes `ok | not_found | forbidden | not_inprogress` map to 200/404/403/409. `validateStatusUpdate` accepts only `done` or `canceled` (400 otherwise).
  - `isValidRequestId()` is a strict 24-hex regex (do not rely on `ObjectId.isValid`, which historically accepted 12-char strings). Invalid id → 400 `{ message: "Invalid donation request id" }`.
  - Tests (`tests/donationRequest.test.js`): validation/query/status unit tests, 401 checks on every endpoint, live model tests for create shape, detail, ownership on edit/delete/status, pagination/filtering and the status flow; all test docs use requester ids starting with `test-p5-<stamp>` and are deleted in `finally`.
  - Phase 6 adds `GET /public` (declared before `/:id`; no emails, pending only) and `PATCH /:id/donate` behind `requireActive`.
  - Phase 7 adds `src/module/user/` and `src/module/stats/` plus staff-only `GET /api/donation-requests`, `GET /api/stats`, `GET /api/stats/chart`, and admin-only `GET /api/users`, `PATCH /api/users/:id/status`, `PATCH /api/users/:id/role`. User status/role changes reject an admin's own id; lists are paginated and role/status values are server-validated.
  - Phase 8 adds public `GET /api/donors/search` in `src/module/donor/`. It filters active accounts with `role: "donor"` by optional blood group, district and upazila, validates location pairs, paginates at 10, and returns only id/name/image/bloodGroup/district/upazila.
  - Phase 9 adds `src/module/funding/`: logged-in `GET /api/fundings`, `POST /api/fundings/checkout`, and `POST /api/fundings/verify`. Checkout accepts only integer BDT 100–100000, creates Stripe hosted Checkout, stores no browser-supplied payment result. Verification retrieves the Stripe session, requires `payment_status === "paid"`, requires metadata `userId === req.user.id`, derives amount/currency server-side, and upserts only by `stripeSessionId`.
  - Phase 11: `vercel.json` deploys `server.js` to Vercel; production env must define exact no-trailing-slash `CLIENT_URL`, Atlas credentials and test Stripe key. Never hardcode or commit secrets.
