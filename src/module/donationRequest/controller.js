import {
  changeRequestStatus,
  deleteRequest,
  donateToRequest,
  editRequest,
  getRequestById,
  insertRequest,
  isValidRequestId,
  listPendingRequests,
  listRequestsByRequester,
  parseListQuery,
  parsePublicListQuery,
  listRequestsForStaff,
  pickFormFields,
  validateRequestInput,
  validateStatusUpdate,
} from "./model.js";

const INVALID_ID_MESSAGE = "Invalid donation request id";
const NOT_FOUND_MESSAGE = "Donation request not found";

function badId(res) {
  return res.status(400).json({ message: INVALID_ID_MESSAGE });
}

/**
 * POST /api/donation-requests
 * Active users only (requireActive). The requester always comes from the
 * verified token; status is always "pending"; donor fields stay empty.
 */
export async function createRequest(req, res) {
  const { errors, value } = validateRequestInput(pickFormFields(req.body));

  if (Object.keys(errors).length > 0) {
    return res.status(400).json({
      message: "Please fix the highlighted fields.",
      errors,
    });
  }

  const request = await insertRequest(req.db, req.user, value);
  return res.status(201).json({
    message: "Donation request created.",
    request,
  });
}

/**
 * GET /api/donation-requests/mine?status=&page=&limit=
 * Logged in. Returns only the caller's own requests:
 * { data, total, page, totalPages }
 */
export async function listMyRequests(req, res) {
  const { errors, value } = parseListQuery(req.query);

  if (Object.keys(errors).length > 0) {
    return res.status(400).json({
      message: "Please check the query parameters.",
      errors,
    });
  }

  const result = await listRequestsByRequester(req.db, req.user.id, value);
  return res.json(result);
}

/**
 * GET /api/donation-requests/public?page=&limit=
 * Public. Returns only pending requests in the public response shape.
 */
export async function listPublicRequests(req, res) {
  const { errors, value } = parsePublicListQuery(req.query);

  if (Object.keys(errors).length > 0) {
    return res.status(400).json({
      message: "Please check the query parameters.",
      errors,
    });
  }

  const result = await listPendingRequests(req.db, value);
  return res.json(result);
}

/**
 * GET /api/donation-requests/:id
 * Logged in. Returns the full request.
 */
export async function listAllRequests(req, res) {
  const { errors, value } = parseListQuery(req.query);
  if (Object.keys(errors).length) {
    return res.status(400).json({ message: "Please check the query parameters.", errors });
  }
  const result = await listRequestsForStaff(req.db, value);
  return res.json(result);
}

export async function getRequest(req, res) {
  const { id } = req.params;
  if (!isValidRequestId(id)) return badId(res);

  const request = await getRequestById(req.db, id);
  if (!request) {
    return res.status(404).json({ message: NOT_FOUND_MESSAGE });
  }

  return res.json({ request });
}

/**
 * PATCH /api/donation-requests/:id
 * Owner or admin. Only the form fields are read from the body; status,
 * requester and donor fields can never be changed here.
 */
export async function updateRequest(req, res) {
  const { id } = req.params;
  if (!isValidRequestId(id)) return badId(res);

  const { errors, value } = validateRequestInput(pickFormFields(req.body));

  if (Object.keys(errors).length > 0) {
    return res.status(400).json({
      message: "Please fix the highlighted fields.",
      errors,
    });
  }

  const result = await editRequest(req.db, id, req.user, value);

  if (result.outcome === "not_found") {
    return res.status(404).json({ message: NOT_FOUND_MESSAGE });
  }
  if (result.outcome === "forbidden") {
    return res.status(403).json({
      message: "You can only edit your own donation requests.",
    });
  }

  return res.json({
    message: "Donation request updated.",
    request: result.request,
  });
}

/**
 * DELETE /api/donation-requests/:id
 * Owner or admin.
 */
export async function removeRequest(req, res) {
  const { id } = req.params;
  if (!isValidRequestId(id)) return badId(res);

  const result = await deleteRequest(req.db, id, req.user);

  if (result.outcome === "not_found") {
    return res.status(404).json({ message: NOT_FOUND_MESSAGE });
  }
  if (result.outcome === "forbidden") {
    return res.status(403).json({
      message: "You can only delete your own donation requests.",
    });
  }

  return res.json({
    message: "Donation request deleted.",
    id,
  });
}

/**
 * PATCH /api/donation-requests/:id/donate
 * Active users only. Atomic: pending -> inprogress; requester cannot donate;
 * a second donor cannot take the same request.
 */
export async function donateRequest(req, res) {
  const { id } = req.params;
  if (!isValidRequestId(id)) return badId(res);

  const result = await donateToRequest(req.db, id, req.user);

  if (result.outcome === "not_found") {
    return res.status(404).json({ message: NOT_FOUND_MESSAGE });
  }
  if (result.outcome === "own_request") {
    return res.status(403).json({
      message: "You cannot donate to your own donation request.",
    });
  }
  if (result.outcome === "not_pending") {
    return res.status(409).json({
      message: "This donation request is no longer pending.",
    });
  }

  return res.json({
    message: "Donation request accepted.",
    request: result.request,
  });
}

/**
 * PATCH /api/donation-requests/:id/status
 * Owner, volunteer or admin. Only from "inprogress" to "done" or "canceled".
 */
export async function updateRequestStatus(req, res) {
  const { id } = req.params;
  if (!isValidRequestId(id)) return badId(res);

  const { errors, value } = validateStatusUpdate(req.body);

  if (Object.keys(errors).length > 0) {
    return res.status(400).json({
      message: "Please fix the highlighted fields.",
      errors,
    });
  }

  const result = await changeRequestStatus(req.db, id, req.user, value.status);

  if (result.outcome === "not_found") {
    return res.status(404).json({ message: NOT_FOUND_MESSAGE });
  }
  if (result.outcome === "forbidden") {
    return res.status(403).json({
      message: "You can only change the status of your own donation requests.",
    });
  }
  if (result.outcome === "not_inprogress") {
    return res.status(409).json({
      message: "Only in-progress requests can be marked done or canceled.",
    });
  }

  return res.json({
    message:
      value.status === "done"
        ? "Donation request marked as done."
        : "Donation request canceled.",
    request: result.request,
  });
}
