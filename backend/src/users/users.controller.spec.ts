import { Test, TestingModule } from '@nestjs/testing';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { User } from './user.entity';

describe('UsersController', () => {
  let controller: UsersController;
  const usersService = { updateMe: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [{ provide: UsersService, useValue: usersService }],
    }).compile();

    controller = module.get<UsersController>(UsersController);
  });

  it('updates the signed-in user and never returns the hash', async () => {
    usersService.updateMe.mockResolvedValue({
      id: 'u1',
      email: 'a@b.com',
      fullName: 'New Name',
      password: '$2b$10$hash',
    });
    const result = await controller.updateMe({ id: 'u1' } as User, {
      fullName: 'New Name',
    });
    expect(usersService.updateMe).toHaveBeenCalledWith('u1', {
      fullName: 'New Name',
    });
    expect(result).toEqual({
      id: 'u1',
      email: 'a@b.com',
      fullName: 'New Name',
    });
  });
});
