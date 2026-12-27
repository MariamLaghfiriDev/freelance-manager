import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { UsersService } from './users.service';
import { User } from './user.entity';

describe('UsersService', () => {
  let service: UsersService;
  let stored: User | null;
  const qb = {
    addSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    getOne: jest.fn(() => Promise.resolve(stored)),
  };
  const repo = {
    create: jest.fn((d: Partial<User>) => d),
    save: jest.fn((d: Partial<User>) => Promise.resolve(d)),
    createQueryBuilder: jest.fn(() => qb),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    stored = {
      id: 'u1',
      email: 'alice@example.com',
      fullName: 'Alice',
      password: await bcrypt.hash('old-secret', 4),
    } as User;
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(User), useValue: repo },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('stores emails lower-cased and trimmed', async () => {
    const user = await service.create({ email: '  Alice@Example.COM ' });
    expect(user.email).toBe('alice@example.com');
  });

  describe('updateMe', () => {
    it('changes the name and leaves the password alone', async () => {
      const before = stored.password;
      const user = await service.updateMe('u1', { fullName: 'Alice B' });
      expect(user.fullName).toBe('Alice B');
      expect(user.password).toBe(before);
      expect(user.passwordChangedAt).toBeUndefined();
      expect(qb.where).toHaveBeenCalledWith('user.id = :id', { id: 'u1' });
    });

    it('changes the password when the current one is right', async () => {
      const before = Date.now();
      const user = await service.updateMe('u1', {
        currentPassword: 'old-secret',
        newPassword: 'new-secret',
      });
      await expect(bcrypt.compare('new-secret', user.password)).resolves.toBe(
        true,
      );
      await expect(bcrypt.compare('old-secret', user.password)).resolves.toBe(
        false,
      );
      expect(user.passwordChangedAt.getTime()).toBeGreaterThanOrEqual(before);
    });

    it('refuses a wrong current password with a 400 and saves nothing', async () => {
      await expect(
        service.updateMe('u1', {
          fullName: 'Mallory',
          currentPassword: 'guess',
          newPassword: 'new-secret',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('changes the currency setting', async () => {
      const user = await service.updateMe('u1', { currency: 'EUR' });
      expect(user.currency).toBe('EUR');
    });

    it('is a 404 when the account is gone', async () => {
      stored = null;
      await expect(
        service.updateMe('u1', { fullName: 'X' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
