import type {RequestHandler} from 'express';

/** Methods the browser clients may use; the gateway fronts every service, so it is the union. */
const ALLOWED_METHODS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
/**
 * Request headers the browser may send: the bearer token, the JSON content type and the booking
 * idempotency key. `Idempotency-Key` makes a booking request non-simple, so the browser preflights
 * it; without it in this list the preflight fails and the booking screen only sees "Failed to fetch".
 */
const ALLOWED_HEADERS = 'Authorization, Content-Type, Idempotency-Key';
/**
 * Response headers the browser may read on an actual (non-preflight) response. `Retry-After` carries
 * the cooldown the verification resend (429) and an open circuit (503) report, so the client can
 * tell the user how long to wait; it is hidden from cross-origin JavaScript unless exposed here.
 */
const EXPOSED_HEADERS = 'Retry-After';
/** How long the browser may cache a preflight answer, in seconds. */
const MAX_AGE_SECONDS = '3600';

/**
 * Cross-Origin Resource Sharing for the browser clients of ShareWay.
 *
 * The gateway is the single public origin the web app talks to, so CORS is answered here once
 * instead of in every upstream service: the gateway reaches the upstreams server-to-server, where
 * the browser's same-origin policy does not apply, so their own CORS configuration is irrelevant
 * to the browser. Without this, a browser on another origin is blocked from every endpoint.
 *
 * Only the configured origins are allowed. A request without an `Origin` header is not a CORS
 * request and passes through untouched. A preflight (an `OPTIONS` carrying
 * `Access-Control-Request-Method`) is answered here with 204 and never reaches an upstream; when
 * its origin is not allowed the answer simply omits the headers and the browser enforces the block.
 */
export function applyCors(allowedOrigins: readonly string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);
  return (req, res, next) => {
    const origin = req.headers.origin;
    const originAllowed = typeof origin === 'string' && allowed.has(origin);

    if (typeof origin === 'string') {
      // The answer depends on the Origin, so shared caches must key on it.
      res.vary('Origin');
      if (originAllowed) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Expose-Headers', EXPOSED_HEADERS);
      }
    }

    const isPreflight =
      req.method === 'OPTIONS' &&
      req.headers['access-control-request-method'] !== undefined;
    if (isPreflight) {
      if (originAllowed) {
        res.setHeader('Access-Control-Allow-Methods', ALLOWED_METHODS);
        res.setHeader('Access-Control-Allow-Headers', ALLOWED_HEADERS);
        res.setHeader('Access-Control-Max-Age', MAX_AGE_SECONDS);
      }
      res.status(204).end();
      return;
    }
    next();
  };
}
