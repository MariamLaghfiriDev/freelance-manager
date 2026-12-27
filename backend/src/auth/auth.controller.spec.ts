import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { User } from '../users/user.entity';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';

describe('AuthController', () => {
  let controller: AuthController;
  const authService = { register: jest.fn(), login: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: authService }],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('delegates login to AuthService', async () => {
    authService.login.mockResolvedValue({ token: 't' });
    await expect(
      controller.login({ email: 'a@b.com', password: 'x' }),
    ).resolves.toEqual({ token: 't' });
  });

  it('returns the signed-in user from /auth/me without the hash', () => {
    const user = {
      id: 'u1',
      email: 'a@b.com',
      fullName: 'Alice',
      password: '$2b$10$hash',
    } as User;
    expect(controller.me(user)).toEqual({
      id: 'u1',
      email: 'a@b.com',
      fullName: 'Alice',
    });
  });

  it('keeps register and login public, but not /auth/me', () => {
    const isPublic = (handler: keyof AuthController) =>
      Reflect.getMetadata(IS_PUBLIC_KEY, AuthController.prototype[handler]) as
        | boolean
        | undefined;
    expect(isPublic('register')).toBe(true);
    expect(isPublic('login')).toBe(true);
    expect(isPublic('me')).toBeUndefined();
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, AuthController)).toBeUndefined();
  });
});
