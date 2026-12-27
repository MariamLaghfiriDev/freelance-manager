import { Body, Controller, Patch } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UsersService } from '../users/users.service';
import { UpdateMeDto } from '../users/dto/update-me.dto';
import { GetUser } from '../common/decorators/get-user.decorator';
import { User } from '../users/user.entity';
import { PublicUser, toPublicUser } from '../users/public-user';
import { AuthService } from './auth.service';
import {
  AUTH_RATE_TTL_MS,
  authRateLimit,
} from '../common/config/auth-rate-limit';

export interface UpdateMeResponse {
  user: PublicUser;
  /** Only after a password change: every earlier token, this session's included, now gets a 401. */
  token?: string;
}

/**
 * The signed-in user's own account, at /users/me. It lives in AuthModule
 * because a password change has to sign a fresh token.
 */
@Controller('users')
export class AccountController {
  constructor(
    private readonly usersService: UsersService,
    private readonly authService: AuthService,
  ) {}

  // Throttled like /auth/login: a stolen token should not get unlimited
  // guesses at the current password.
  @Patch('me')
  @Throttle({
    default: { ttl: AUTH_RATE_TTL_MS, limit: () => authRateLimit() },
  })
  async updateMe(
    @GetUser() user: User,
    @Body() dto: UpdateMeDto,
  ): Promise<UpdateMeResponse> {
    const updated = await this.usersService.updateMe(user.id, dto);
    const response: UpdateMeResponse = { user: toPublicUser(updated) };
    if (dto.newPassword !== undefined) {
      response.token = this.authService.tokenFor(updated);
    }
    return response;
  }
}
