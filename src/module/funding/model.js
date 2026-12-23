import Stripe from "stripe";

export const MIN_AMOUNT = 100;
export const MAX_AMOUNT = 100000;

export function validateCheckoutAmount(body) {
  const amount = body?.amount;
  const errors = {};
  if (!Number.isInteger(amount) || amount < MIN_AMOUNT || amount > MAX_AMOUNT) {
    errors.amount = `Amount must be an integer from ${MIN_AMOUNT} to ${MAX_AMOUNT} BDT.`;
  }
  return { errors, value: Number.isInteger(amount) ? amount : null };
}

export function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    const error = new Error("Stripe is not configured");
    error.status = 503;
    throw error;
  }
  return new Stripe(key);
}

export function serializeFunding(doc) {
  if (!doc) return null;
  return {
    id: doc._id?.toString(),
    userId: doc.userId,
    userName: doc.userName,
    amount: doc.amount,
    currency: doc.currency || "bdt",
    stripeSessionId: doc.stripeSessionId,
    paymentIntentId: doc.paymentIntentId || null,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt || null,
  };
}

export async function verifyAndStoreFunding(db, sessionId, user) {
  const stripe = getStripe();
  const session = await stripe.checkout.sessions.retrieve(sessionId);

  if (session.payment_status !== "paid") {
    return { outcome: "not_paid", status: session.status || null };
  }
  if (session.metadata?.userId !== user.id) {
    return { outcome: "wrong_user" };
  }

  const amount = Math.round((session.amount_total || 0) / 100);
  const currency = String(session.currency || "bdt").toLowerCase();
  if (!Number.isInteger(amount) || amount < MIN_AMOUNT || amount > MAX_AMOUNT) {
    return { outcome: "bad_amount" };
  }

  const record = {
    userId: user.id,
    userName: user.name,
    amount,
    currency,
    stripeSessionId: session.id,
    paymentIntentId: typeof session.payment_intent === "string" ? session.payment_intent : null,
    createdAt: new Date(),
  };

  const collection = db.collection("fundings");
  await collection.updateOne(
    { stripeSessionId: session.id },
    { $setOnInsert: record },
    { upsert: true },
  );

  const saved = await collection.findOne({ stripeSessionId: session.id });
  return { outcome: "ok", funding: serializeFunding(saved) };
}

export async function listFundings(db) {
  const collection = db.collection("fundings");
  const docs = await collection
    .find(
      {},
      { projection: { userName: 1, amount: 1, createdAt: 1 } },
    )
    .sort({ createdAt: -1, _id: -1 })
    .toArray();

  return docs.map((doc) => ({
    id: doc._id?.toString(),
    userName: doc.userName || "Anonymous supporter",
    amount: doc.amount,
    createdAt:
      doc.createdAt instanceof Date
        ? doc.createdAt.toISOString()
        : doc.createdAt || null,
  }));
}
