import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from './user.entity';
import { UpdateMeDto } from './dto/update-me.dto';

export const BCRYPT_ROUNDS = 10;

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
  ) {}

  /** Case-insensitive lookup (also matches accounts created before emails were normalized). */
  findByEmail(email: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .where('LOWER(user.email) = :email', { email: normalizeEmail(email) })
      .getOne();
  }

  /** Same as findByEmail but includes the password hash, for login only. */
  findByEmailWithPassword(email: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('LOWER(user.email) = :email', { email: normalizeEmail(email) })
      .getOne();
  }

  findById(id: string): Promise<User | null> {
    return this.usersRepository.findOne({ where: { id } });
  }

  async create(data: Partial<User>): Promise<User> {
    const user = this.usersRepository.create({
      ...data,
      email: data.email ? normalizeEmail(data.email) : data.email,
    });
    return this.usersRepository.save(user);
  }

  /**
   * Name and password change for the signed-in account. A wrong current
   * password is a 400, not a 401: the frontend treats any 401 as an expired
   * session and signs the user out.
   */
  async updateMe(id: string, dto: UpdateMeDto): Promise<User> {
    const user = await this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('user.id = :id', { id })
      .getOne();
    if (!user) throw new NotFoundException('User not found');

    if (dto.newPassword !== undefined && dto.currentPassword !== undefined) {
      const ok = await bcrypt.compare(dto.currentPassword, user.password);
      if (!ok) throw new BadRequestException('Current password is incorrect');
      user.password = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS);
      user.passwordChangedAt = new Date();
    }
    if (dto.fullName !== undefined) user.fullName = dto.fullName;
    if (dto.currency !== undefined) user.currency = dto.currency;

    return this.usersRepository.save(user);
  }
}
