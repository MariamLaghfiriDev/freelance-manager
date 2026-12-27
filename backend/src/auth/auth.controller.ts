import { Controller, Get, Post, Body } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { Public } from '../common/decorators/public.decorator';
import { GetUser } from '../common/decorators/get-user.decorator';
import { User } from '../users/user.entity';
import { toPublicUser } from '../users/public-user';
import {
  AUTH_RATE_TTL_MS,
  authRateLimit,
} from '../common/config/auth-rate-limit';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  @Throttle({
    default: { ttl: AUTH_RATE_TTL_MS, limit: () => authRateLimit() },
  })
  register(@Body() registerDto: RegisterDto) {
    return this.authService.register(registerDto);
  }

  @Public()
  @Post('login')
  @Throttle({
    default: { ttl: AUTH_RATE_TTL_MS, limit: () => authRateLimit() },
  })
  login(@Body() loginDto: LoginDto) {
    return this.authService.login(loginDto);
  }

  /** The signed-in account, freshly read by JwtStrategy.validate. */
  @Get('me')
  me(@GetUser() user: User) {
    return toPublicUser(user);
  }
}
