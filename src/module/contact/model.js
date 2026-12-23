/**
 * Contact messages: validation and database access.
 *
 * Collection: contacts
 *   { name, email, message, createdAt }
 *
 * Only these four fields are ever written; anything else in the request body
 * is ignored.
 */
export const CONTACTS_COLLECTION = "contacts";

export const CONTACT_LIMITS = {
  nameMin: 2,
  nameMax: 80,
  emailMax: 254,
  messageMin: 10,
  messageMax: 2000,
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Validates and normalises the contact form body on the server.
 * Returns `{ errors, value }` where `errors` maps field names to messages.
 */
export function validateContactInput(input) {
  const source =
    input && typeof input === "object" && !Array.isArray(input) ? input : {};

  const name = cleanText(source.name).replace(/\s+/g, " ");
  const email = cleanText(source.email).toLowerCase();
  const message = cleanText(source.message);

  const errors = {};

  if (name.length < CONTACT_LIMITS.nameMin) {
    errors.name = "Please enter your name (at least 2 characters).";
  } else if (name.length > CONTACT_LIMITS.nameMax) {
    errors.name = "Name must be 80 characters or fewer.";
  }

  if (email.length === 0) {
    errors.email = "Email is required.";
  } else if (email.length > CONTACT_LIMITS.emailMax || !EMAIL_PATTERN.test(email)) {
    errors.email = "Enter a valid email address.";
  }

  if (message.length < CONTACT_LIMITS.messageMin) {
    errors.message = "Please write at least 10 characters in your message.";
  } else if (message.length > CONTACT_LIMITS.messageMax) {
    errors.message = "Message must be 2000 characters or fewer.";
  }

  return { errors, value: { name, email, message } };
}

/** Inserts a validated contact message and returns its id. */
export async function insertContact(db, { name, email, message }) {
  const doc = {
    name,
    email,
    message,
    createdAt: new Date(),
  };
  const result = await db.collection(CONTACTS_COLLECTION).insertOne(doc);
  return { id: result.insertedId.toString(), createdAt: doc.createdAt };
}
