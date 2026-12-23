import { insertContact, validateContactInput } from "./model.js";

/**
 * POST /api/contacts (public)
 * Body: { name, email, message }
 * Saves the message in the `contacts` collection. Extra fields are ignored.
 */
export async function createContact(req, res) {
  const { errors, value } = validateContactInput(req.body);

  if (Object.keys(errors).length > 0) {
    return res.status(400).json({
      message: "Please fix the highlighted fields.",
      errors,
    });
  }

  const { id } = await insertContact(req.db, value);
  return res.status(201).json({
    message: "Thanks! Your message has been sent.",
    id,
  });
}
