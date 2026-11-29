import type {CircuitSettings} from './circuits.js';
import {resolveRoutes, type ResolvedRoute} from './routes.js';

/** Settings of the gateway, read from environment variables. */
export interface GatewayConfig {
  port: number;
  /** URL where clients reach the gateway; the API documents point "Try it out" to it. */
  publicUrl: string;
  jwtSecret: string;
  /** Browser origins allowed to call the gateway (CORS). Empty means no cross-origin browser. */
  corsAllowedOrigins: string[];
  /** Base URL of the monolith. No route reads it anymore now that all of them are standalone. */
  monolithUrl: string;
  /** Route table with the upstream that serves each service right now. */
  routes: ResolvedRoute[];
  /** Express "trust proxy" setting, so client IPs are right behind a load balancer. */
  trustProxy: boolean | number | string;
  rateLimit: {windowMs: number; max: number};
  /** Time without an answer from an upstream before the gateway answers 504. */
  upstreamTimeoutMs: number;
  circuit: CircuitSettings;
  /** Pino level: fatal, error, warn, info, debug, trace or silent. */
  logLevel: string;
}

export function loadConfig(
  env: NodeJS.ProcessEnv = process.env,
): GatewayConfig {
  const port = Number(env.PORT ?? 8000);
  const monolithUrl = env.UPSTREAM_MONOLITH ?? '';
  return {
    port,
    publicUrl: env.PUBLIC_URL ?? `http://localhost:${port}`,
    jwtSecret: requireStrongSecret(env, 'JWT_SECRET'),
    corsAllowedOrigins: parseOrigins(env.CORS_ALLOWED_ORIGINS),
    monolithUrl,
    routes: resolveRoutes(env, monolithUrl),
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    rateLimit: {
      windowMs: Number(env.RATE_LIMIT_WINDOW_MS ?? 60_000),
      max: Number(env.RATE_LIMIT_MAX ?? 100),
    },
    upstreamTimeoutMs: Number(env.UPSTREAM_TIMEOUT_MS ?? 10_000),
    circuit: {
      errorThresholdPercentage: Number(
        env.CIRCUIT_ERROR_THRESHOLD_PERCENT ?? 50,
      ),
      volumeThreshold: Number(env.CIRCUIT_VOLUME_THRESHOLD ?? 5),
      resetTimeoutMs: Number(env.CIRCUIT_RESET_TIMEOUT_MS ?? 30_000),
    },
    logLevel: env.LOG_LEVEL ?? 'info',
  };
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) {
    throw new Error(`Missing required environment variable ${name}`);
  }
  return value;
}

/** Minimum length of the HS256 secret, so a short, guessable key cannot be used. */
const MIN_JWT_SECRET_BYTES = 32;

function requireStrongSecret(env: NodeJS.ProcessEnv, name: string): string {
  const value = required(env, name);
  if (Buffer.byteLength(value, 'utf8') < MIN_JWT_SECRET_BYTES) {
    throw new Error(
      `Environment variable ${name} must be at least ${MIN_JWT_SECRET_BYTES} bytes long`,
    );
  }
  return value;
}

/** Reads a comma-separated list of allowed origins, trimming blanks and dropping empty entries. */
function parseOrigins(value: string | undefined): string[] {
  if (!value) {
    return [];
  }
  return value
    .split(',')
    .map(origin => origin.trim())
    .filter(origin => origin.length > 0);
}

function parseTrustProxy(value: string | undefined): boolean | number | string {
  if (value === undefined || value === '' || value === 'false') {
    return false;
  }
  if (value === 'true') {
    return true;
  }
  // A plain integer is a hop count ("1" trusts the first proxy). Anything else is an Express
  // trust-proxy expression such as "loopback", "uniquelocal" or a comma-separated subnet list, and
  // is passed through untouched; turning it into NaN would silently trust no proxy at all.
  const hops = Number(value);
  return Number.isNaN(hops) ? value : hops;
}
