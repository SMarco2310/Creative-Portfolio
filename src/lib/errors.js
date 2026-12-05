/**
 * Convex wraps server errors as "[CONVEX M(fn)] [Request ID: …] Server Error
 * Uncaught Error: <message>\n    at …". Show people only <message>.
 */
export function friendlyError(error) {
  const text = String(error?.message ?? error);
  const match = text.match(/Uncaught Error: ([^\n]*)/);
  return (match ? match[1] : text.split("\n")[0]).trim();
}
