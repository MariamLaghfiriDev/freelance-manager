import { DEFAULT_AUTH_RATE_LIMIT, authRateLimit } from './auth-rate-limit';

describe('authRateLimit', () => {
  const original = process.env.AUTH_RATE_LIMIT;

  afterEach(() => {
    if (original === undefined) delete process.env.AUTH_RATE_LIMIT;
    else process.env.AUTH_RATE_LIMIT = original;
  });

  it('is 5 when nothing sets it, which is what production gets', () => {
    delete process.env.AUTH_RATE_LIMIT;
    expect(authRateLimit()).toBe(DEFAULT_AUTH_RATE_LIMIT);
    expect(DEFAULT_AUTH_RATE_LIMIT).toBe(5);
  });

  it('takes the value from the environment', () => {
    process.env.AUTH_RATE_LIMIT = '50';
    expect(authRateLimit()).toBe(50);
  });

  it('falls back rather than locking everyone out', () => {
    for (const bad of ['', '   ', '0', '-1', 'lots', '2.5']) {
      process.env.AUTH_RATE_LIMIT = bad;
      expect(authRateLimit()).toBe(DEFAULT_AUTH_RATE_LIMIT);
    }
  });
});
