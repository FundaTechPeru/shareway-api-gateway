import type {RequestHandler} from 'express';

/** Methods the browser clients may use; the gateway fronts every service, so it is the union. */
const ALLOWED_METHODS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
/** Request headers the browser may send: the bearer token and the JSON content type. */
const ALLOWED_HEADERS = 'Authorization, Content-Type';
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
