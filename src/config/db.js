import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI;
const dbName = process.env.DB_NAME || "roktosetu";

let client;
let connectionPromise;
let indexesPromise;

/** True when MONGODB_URI is present. Does not reveal the value. */
export function isDbConfigured() {
  return Boolean(uri);
}

function getClient() {
  if (!uri) {
    const error = new Error("MONGODB_URI is not configured");
    error.status = 503;
    throw error;
  }
  if (!client) {
    client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
  }
  return client;
}

/**
 * Connect once and cache the promise. A failed attempt is cleared so the next
 * request can retry instead of failing forever.
 */
export async function connectDB() {
  const mongoClient = getClient();
  if (!connectionPromise) {
    connectionPromise = mongoClient.connect().catch((error) => {
      connectionPromise = undefined;
      throw error;
    });
  }
  await connectionPromise;
  return mongoClient;
}

/**
 * Indexes:
 * - unique index on fundings.stripeSessionId so verifying the same Stripe
 *   Checkout session twice can never create a second funding record;
 * - indexes on donationRequests for the "my requests" list (newest first,
 *   optional status filter) and the public/all-requests lists added later.
 */
export async function ensureIndexes(db) {
  if (!indexesPromise) {
    indexesPromise = Promise.all([
      db
        .collection("fundings")
        .createIndex(
          { stripeSessionId: 1 },
          { unique: true, name: "uniq_stripe_session_id" },
        ),
      db
        .collection("donationRequests")
        .createIndex(
          { requesterId: 1, createdAt: -1 },
          { name: "requester_created" },
        ),
      db
        .collection("donationRequests")
        .createIndex(
          { status: 1, createdAt: -1 },
          { name: "status_created" },
        ),
    ]).catch((error) => {
      indexesPromise = undefined;
      throw error;
    });
  }
  return indexesPromise;
}

/** Returns the shared database handle with required indexes ensured. */
export async function getDB() {
  const mongoClient = await connectDB();
  const db = mongoClient.db(dbName);
  await ensureIndexes(db);
  return db;
}

/**
 * Closes the shared client and resets cached state. Used by tests and
 * graceful shutdown so the process can exit cleanly. A later call to
 * connectDB() opens a fresh client.
 */
export async function closeDB() {
  const current = client;
  client = undefined;
  connectionPromise = undefined;
  indexesPromise = undefined;
  if (current) {
    await current.close();
  }
}
