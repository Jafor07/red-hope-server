/** 404 handler for unknown routes. */
export function notFoundHandler(req, res) {
  res.status(404).json({ message: "Route not found" });
}

/**
 * Single error handler for the whole API. Keeps error responses consistent and
 * never leaks stack traces or database details to clients.
 */
export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  // express.json() throws this when the request body is not valid JSON.
  if (error?.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Invalid JSON body" });
  }

  const rawStatus = Number(error?.status || error?.statusCode);
  const status =
    Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus < 600
      ? rawStatus
      : 500;

  if (status >= 500) {
    console.error(`[error] ${req.method} ${req.originalUrl}:`, error?.message || error);
    return res.status(500).json({ message: "Internal server error" });
  }

  return res.status(status).json({ message: error?.message || "Request failed" });
}
