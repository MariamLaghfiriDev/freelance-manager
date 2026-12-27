import {
  Injectable,
  UnauthorizedException,
  ConflictException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { BCRYPT_ROUNDS, UsersService } from '../users/users.service';
import { toPublicUser } from '../users/public-user';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import * as bcrypt from 'bcrypt';
import { User } from '../users/user.entity';
import { payloadFor } from './token';

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
  ) {}

  async register(registerDto: RegisterDto) {
    const existingUser = await this.usersService.findByEmail(registerDto.email);
    if (existingUser) {
      throw new ConflictException('Email already exists');
    }

    const hashedPassword = await bcrypt.hash(
      registerDto.password,
      BCRYPT_ROUNDS,
    );
    const user = await this.usersService.create({
      ...registerDto,
      password: hashedPassword,
    });

    return { token: this.tokenFor(user), user: toPublicUser(user) };
  }

  async login(loginDto: LoginDto) {
    const user = await this.usersService.findByEmailWithPassword(
      loginDto.email,
    );
    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isPasswordValid = await bcrypt.compare(
      loginDto.password,
      user.password,
    );
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return { token: this.tokenFor(user), user: toPublicUser(user) };
  }

  /** A sign-in token for this account, tied to its current password. */
  tokenFor(user: User): string {
    return this.jwtService.sign(payloadFor(user));
  }
}
