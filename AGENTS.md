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
- `src/config/db.js` caches the connection promise and creates the unique index on `fundings.stripeSessionId`. `getDB()` returns the shared database handle with indexes ensured; `closeDB()` closes the client and resets cached state (used by tests).
- CORS origin is `process.env.CLIENT_URL` (must match the client `BETTER_AUTH_URL` exactly, no trailing slash).
- `GET /api/auth/me` is mounted at `/api/auth` (verifyToken) as the live JWT check endpoint.
- Contact module (Phase 3): `POST /api/contacts` is public, uses `databaseMiddleware`, validates with `validateContactInput()` (name 2–80, email ≤254 and pattern-checked, message 10–2000; extra body fields ignored) and inserts only `{ name, email, message, createdAt }` into the `contacts` collection. Tests cover validation, a live insert (cleaned up after) and the over-length rejection.
