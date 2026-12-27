import { CURRENCY_COLUMN } from '../common/currency/currency';
import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  email: string;

  // Never returned by default queries; use UsersService.findByEmailWithPassword.
  @Column({ select: false })
  password: string;

  @Column()
  fullName: string;

  // Set on every password change. Tokens signed before it are refused by
  // JwtStrategy, so a change signs out every other session (roadmap 5.1).
  @Column({ type: 'timestamptz', nullable: true })
  passwordChangedAt: Date | null;

  // What new projects and invoices default to (roadmap 5.4). An invoice keeps
  // its own currency, so changing this never changes an existing one.
  @Column(CURRENCY_COLUMN)
  currency: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
