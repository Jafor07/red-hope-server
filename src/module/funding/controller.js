import {
  getStripe,
  listFundings,
  validateCheckoutAmount,
  verifyAndStoreFunding,
} from "./model.js";

export async function createCheckout(req, res, next) {
  const { errors, value: amount } = validateCheckoutAmount(req.body);
  if (Object.keys(errors).length) {
    return res.status(400).json({ message: "Please check the request body.", errors });
  }

  try {
    const stripe = getStripe();
    const clientUrl = (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/$/, "");
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: [{
        quantity: 1,
        price_data: {
          currency: "bdt",
          unit_amount: amount * 100,
          product_data: {
            name: "RoktoSetu blood donation fund",
            description: `Supporting blood donation efforts - ${amount} BDT`,
          },
        },
      }],
      metadata: { userId: req.user.id, userName: req.user.name },
      success_url: `${clientUrl}/funding/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientUrl}/funding`,
    });

    return res.status(200).json({
      message: "Stripe Checkout session created.",
      url: session.url,
      sessionId: session.id,
    });
  } catch (error) {
    if (error?.status === 503) return res.status(503).json({ message: error.message });
    return next(error);
  }
}

export async function verifyFunding(req, res, next) {
  const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "";
  if (!sessionId) {
    return res.status(400).json({
      message: "Please check the request body.",
      errors: { sessionId: "A Stripe Checkout session id is required." },
    });
  }

  try {
    const result = await verifyAndStoreFunding(req.db, sessionId, req.user);
    if (result.outcome === "not_paid") {
      return res.status(409).json({ message: "This payment has not been completed.", status: result.status });
    }
    if (result.outcome === "wrong_user") {
      return res.status(403).json({ message: "This payment belongs to another account." });
    }
    if (result.outcome === "bad_amount") {
      return res.status(400).json({ message: "The Stripe payment amount is invalid." });
    }
    return res.json({ message: "Payment verified.", funding: result.funding });
  } catch (error) {
    if (error?.status === 503) return res.status(503).json({ message: error.message });
    if (error?.type === "StripeInvalidRequestError") {
      return res.status(404).json({ message: "Stripe Checkout session not found." });
    }
    return next(error);
  }
}

export async function getFundings(req, res) {
  return res.json({ data: await listFundings(req.db, req.user) });
}
