import { JwtService } from '@nestjs/jwt';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { payloadFor, signedBeforePasswordChange, JwtPayload } from './token';
import { JwtStrategy } from './jwt.strategy';
import { UsersService } from '../users/users.service';
import { User } from '../users/user.entity';

describe('sign-in tokens and password changes', () => {
  it('a never-changed password puts no pwd claim in the token', () => {
    expect(payloadFor({ id: 'u1', email: 'a@b.com' })).toEqual({
      sub: 'u1',
      email: 'a@b.com',
    });
  });

  it('compares to the millisecond, not the second', () => {
    const changed = new Date('2026-12-27T10:00:00.500Z');
    // Same second as the change, but signed before it.
    expect(
      signedBeforePasswordChange(
        { sub: 'u1', email: 'a', pwd: changed.getTime() - 400 },
        changed,
      ),
    ).toBe(true);
    expect(
      signedBeforePasswordChange(
        { sub: 'u1', email: 'a', pwd: changed.getTime() },
        changed,
      ),
    ).toBe(false);
    expect(signedBeforePasswordChange({ sub: 'u1', email: 'a' }, null)).toBe(
      false,
    );
  });

  describe('JwtStrategy, end to end with real signed tokens', () => {
    const jwt = new JwtService({ secret: 'test-secret' });
    const user = {
      id: 'u1',
      email: 'a@b.com',
      fullName: 'Alice',
      passwordChangedAt: null,
    } as User;
    const usersService = { findById: jest.fn(() => Promise.resolve(user)) };
    const strategy = new JwtStrategy(
      { getOrThrow: () => 'test-secret' } as unknown as ConfigService,
      usersService as unknown as UsersService,
    );
    const validate = (token: string) =>
      strategy.validate(jwt.verify<JwtPayload>(token));

    it('an old token gets 401 after the change; the new one works', async () => {
      const oldToken = jwt.sign(payloadFor(user));
      await expect(validate(oldToken)).resolves.toBe(user);

      user.passwordChangedAt = new Date();
      const newToken = jwt.sign(payloadFor(user));

      await expect(validate(oldToken)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      await expect(validate(newToken)).resolves.toBe(user);
    });

    it('a second change also ends the token from the first', async () => {
      user.passwordChangedAt = new Date(Date.now() - 1000);
      const first = jwt.sign(payloadFor(user));
      user.passwordChangedAt = new Date();
      await expect(validate(first)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });
  });
});
