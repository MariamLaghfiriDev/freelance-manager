import { Test, TestingModule } from '@nestjs/testing';
import { AccountController } from './account.controller';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { User } from '../users/user.entity';

describe('AccountController (PATCH /users/me)', () => {
  let controller: AccountController;
  const updated = {
    id: 'u1',
    email: 'a@b.com',
    fullName: 'New Name',
    password: '$2b$10$hash',
    passwordChangedAt: new Date(),
  };
  const usersService = { updateMe: jest.fn(() => Promise.resolve(updated)) };
  const authService = { tokenFor: jest.fn(() => 'fresh-token') };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AccountController],
      providers: [
        { provide: UsersService, useValue: usersService },
        { provide: AuthService, useValue: authService },
      ],
    }).compile();

    controller = module.get<AccountController>(AccountController);
  });

  it('a rename returns the user, no hash and no new token', async () => {
    const result = await controller.updateMe({ id: 'u1' } as User, {
      fullName: 'New Name',
    });
    expect(usersService.updateMe).toHaveBeenCalledWith('u1', {
      fullName: 'New Name',
    });
    expect(result).toEqual({
      user: { id: 'u1', email: 'a@b.com', fullName: 'New Name' },
    });
    expect(authService.tokenFor).not.toHaveBeenCalled();
  });

  it('a password change returns a token signed for the updated account', async () => {
    const result = await controller.updateMe({ id: 'u1' } as User, {
      currentPassword: 'old-secret',
      newPassword: 'new-secret',
    });
    expect(authService.tokenFor).toHaveBeenCalledWith(updated);
    expect(result.token).toBe('fresh-token');
    expect(JSON.stringify(result)).not.toContain('$2b$');
  });
});
