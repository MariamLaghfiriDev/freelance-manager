import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';

describe('AuthService', () => {
  let service: AuthService;
  const usersService = {
    findByEmail: jest.fn(),
    findByEmailWithPassword: jest.fn(),
    create: jest.fn(),
  };
  const jwtService = { sign: jest.fn().mockReturnValue('signed-token') };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: usersService },
        { provide: JwtService, useValue: jwtService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('rejects registration with an existing email', async () => {
    usersService.findByEmail.mockResolvedValue({ id: '1' });
    await expect(
      service.register({
        fullName: 'A',
        email: 'a@b.com',
        password: 'secret12',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('hashes the password on register and never returns it', async () => {
    usersService.findByEmail.mockResolvedValue(null);
    usersService.create.mockImplementation((data: { password: string }) => ({
      id: '1',
      email: 'a@b.com',
      fullName: 'A',
      password: data.password,
    }));
    const res = await service.register({
      fullName: 'A',
      email: 'a@b.com',
      password: 'secret12',
    });
    const saved = usersService.create.mock.calls[0][0] as { password: string };
    expect(saved.password).not.toBe('secret12');
    expect(JSON.stringify(res)).not.toContain(saved.password);
    expect(res.token).toBe('signed-token');
  });

  it('rejects a wrong password', async () => {
    usersService.findByEmailWithPassword.mockResolvedValue({
      id: '1',
      email: 'a@b.com',
      password: await bcrypt.hash('right-pass', 4),
    });
    await expect(
      service.login({ email: 'a@b.com', password: 'wrong-pass' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
