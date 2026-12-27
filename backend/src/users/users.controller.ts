import { Body, Controller, Patch } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UsersService } from './users.service';
import { UpdateMeDto } from './dto/update-me.dto';
import { GetUser } from '../common/decorators/get-user.decorator';
import { User } from './user.entity';
import { toPublicUser } from './public-user';
import {
  AUTH_RATE_TTL_MS,
  authRateLimit,
} from '../common/config/auth-rate-limit';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // Throttled like /auth/login: a stolen token should not get unlimited
  // guesses at the current password.
  @Patch('me')
  @Throttle({
    default: { ttl: AUTH_RATE_TTL_MS, limit: () => authRateLimit() },
  })
  async updateMe(@GetUser() user: User, @Body() dto: UpdateMeDto) {
    return toPublicUser(await this.usersService.updateMe(user.id, dto));
  }
}
