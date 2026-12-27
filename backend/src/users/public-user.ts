import { User } from './user.entity';

/** What the API shows of an account: never the password hash. */
export interface PublicUser {
  id: string;
  email: string;
  fullName: string;
  currency: string;
}

export const toPublicUser = (user: User): PublicUser => ({
  id: user.id,
  email: user.email,
  fullName: user.fullName,
  currency: user.currency,
});
