import type {Express} from 'express';
import request from 'supertest';
import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {
  bearer,
  startUpstream,
  testApp,
  token,
  type FakeUpstream,
} from './helpers.js';

const WEB_ORIGIN = 'https://shareway-web-app.onrender.com';
const DEV_ORIGIN = 'http://localhost:4200';
const OTHER_ORIGIN = 'https://attacker.example.com';

describe('CORS', () => {
  let upstream: FakeUpstream;
  let app: Express;

  beforeAll(async () => {
    upstream = await startUpstream();
    app = testApp({
      CORS_ALLOWED_ORIGINS: `${WEB_ORIGIN}, ${DEV_ORIGIN}`,
      UPSTREAM_DRIVER_MANAGEMENT: upstream.url,
      UPSTREAM_BOOKING_PRICING: upstream.url,
    });
  });

  afterAll(() => upstream.close());
  beforeEach(() => {
    upstream.received.length = 0;
  });

  it('answers a preflight from an allowed origin at the gateway', async () => {
    const response = await request(app)
      .options('/api/v1/bookings')
      .set('Origin', WEB_ORIGIN)
      .set('Access-Control-Request-Method', 'POST');

    expect(response.status).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe(WEB_ORIGIN);
    expect(response.headers['access-control-allow-methods']).toContain('POST');
    expect(response.headers['access-control-allow-headers']).toContain(
      'Authorization',
    );
    // The gateway answers the preflight, so it never reaches an upstream service.
    expect(upstream.received).toHaveLength(0);
  });

  it('allows the booking Idempotency-Key header on a preflight', async () => {
    const response = await request(app)
      .options('/api/v1/bookings')
      .set('Origin', WEB_ORIGIN)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'idempotency-key');

    expect(response.status).toBe(204);
    // Without this the browser blocks the booking POST before it is ever sent.
    expect(response.headers['access-control-allow-headers']).toContain(
      'Idempotency-Key',
    );
  });

  it('echoes the allow-origin header on an actual proxied response', async () => {
    const response = await request(app)
      .get('/api/v1/bookings')
      .set('Origin', DEV_ORIGIN)
      .set('Authorization', bearer(token({role: 'PASSENGER'})));

    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBe(DEV_ORIGIN);
    expect(response.headers.vary).toContain('Origin');
    // So the browser can read the cooldown header the services and the gateway send.
    expect(response.headers['access-control-expose-headers']).toContain(
      'Retry-After',
    );
    expect(upstream.received).toHaveLength(1);
  });

  it('does not allow an origin outside the configured list', async () => {
    const response = await request(app)
      .options('/api/v1/bookings')
      .set('Origin', OTHER_ORIGIN)
      .set('Access-Control-Request-Method', 'POST');

    expect(response.status).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    // Still answered at the gateway rather than forwarded, even when the origin is not allowed.
    expect(upstream.received).toHaveLength(0);
  });

  it('adds no allow-origin header to a request without an Origin', async () => {
    const response = await request(app)
      .get('/api/v1/bookings')
      .set('Authorization', bearer(token({role: 'PASSENGER'})));

    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('allows no origin when none are configured', async () => {
    const closed = testApp({UPSTREAM_BOOKING_PRICING: upstream.url});

    const response = await request(closed)
      .options('/api/v1/bookings')
      .set('Origin', WEB_ORIGIN)
      .set('Access-Control-Request-Method', 'POST');

    expect(response.status).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });
});
