import {describe, expect, it} from 'vitest';
import {loadConfig} from '../src/config.js';

const JWT_SECRET = 'test-secret-with-at-least-32-bytes-long';

describe('loadConfig jwt secret', () => {
  it('throws when JWT_SECRET is missing', () => {
    expect(() => loadConfig({})).toThrow(/JWT_SECRET/);
  });

  it('throws when JWT_SECRET is shorter than 32 bytes', () => {
    expect(() => loadConfig({JWT_SECRET: 'too-short-secret'})).toThrow(
      /at least 32 bytes/,
    );
  });

  it('accepts a secret of at least 32 bytes', () => {
    expect(loadConfig({JWT_SECRET}).jwtSecret).toBe(JWT_SECRET);
  });
});

describe('loadConfig cors origins', () => {
  it('has no allowed origins by default', () => {
    expect(loadConfig({JWT_SECRET}).corsAllowedOrigins).toEqual([]);
  });

  it('splits a comma-separated list and trims the entries', () => {
    expect(
      loadConfig({
        JWT_SECRET,
        CORS_ALLOWED_ORIGINS: 'https://a.test, https://b.test ,',
      }).corsAllowedOrigins,
    ).toEqual(['https://a.test', 'https://b.test']);
  });
});

describe('loadConfig trust proxy', () => {
  it('is disabled by default and for the false/empty values', () => {
    expect(loadConfig({JWT_SECRET}).trustProxy).toBe(false);
    expect(loadConfig({JWT_SECRET, TRUST_PROXY: ''}).trustProxy).toBe(false);
    expect(loadConfig({JWT_SECRET, TRUST_PROXY: 'false'}).trustProxy).toBe(
      false,
    );
  });

  it('enables every proxy with true', () => {
    expect(loadConfig({JWT_SECRET, TRUST_PROXY: 'true'}).trustProxy).toBe(true);
  });

  it('reads a plain integer as a hop count', () => {
    expect(loadConfig({JWT_SECRET, TRUST_PROXY: '2'}).trustProxy).toBe(2);
  });

  it('keeps an Express trust-proxy expression instead of turning it into NaN', () => {
    expect(loadConfig({JWT_SECRET, TRUST_PROXY: 'loopback'}).trustProxy).toBe(
      'loopback',
    );
    expect(
      loadConfig({JWT_SECRET, TRUST_PROXY: '127.0.0.1, 10.0.0.0/8'}).trustProxy,
    ).toBe('127.0.0.1, 10.0.0.0/8');
  });
});
