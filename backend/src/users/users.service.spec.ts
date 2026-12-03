import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { UsersService } from './users.service';
import { User } from './user.entity';

describe('UsersService', () => {
  let service: UsersService;
  const repo = {
    create: jest.fn((d: Partial<User>) => d),
    save: jest.fn((d: Partial<User>) => Promise.resolve(d)),
  };

  beforeEach(async () => {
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
});
