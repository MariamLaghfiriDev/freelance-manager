import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateMeDto } from './update-me.dto';

const failures = async (body: Record<string, unknown>) =>
  (
    await validate(plainToInstance(UpdateMeDto, body), {
      whitelist: true,
      forbidNonWhitelisted: true,
    })
  )
    .map((e) => e.property)
    .sort();

describe('UpdateMeDto', () => {
  it('accepts an empty body, a name, or a full password change', async () => {
    expect(await failures({})).toEqual([]);
    expect(await failures({ fullName: 'Alice B' })).toEqual([]);
    expect(
      await failures({
        currentPassword: 'old-secret',
        newPassword: 'new-secret',
      }),
    ).toEqual([]);
  });

  it('refuses a blank or null name', async () => {
    expect(await failures({ fullName: '   ' })).toEqual(['fullName']);
    expect(await failures({ fullName: null })).toEqual(['fullName']);
  });

  it('trims the name', () => {
    expect(
      plainToInstance(UpdateMeDto, { fullName: '  Alice  ' }).fullName,
    ).toBe('Alice');
  });

  it('needs both password fields once either is sent', async () => {
    expect(await failures({ newPassword: 'new-secret' })).toEqual([
      'currentPassword',
    ]);
    expect(await failures({ currentPassword: 'old-secret' })).toEqual([
      'newPassword',
    ]);
  });

  it('applies the RegisterDto rules to the new password', async () => {
    expect(
      await failures({ currentPassword: 'old-secret', newPassword: 'short' }),
    ).toEqual(['newPassword']);
    expect(
      await failures({
        currentPassword: 'old-secret',
        newPassword: 'x'.repeat(73),
      }),
    ).toEqual(['newPassword']);
  });

  it('does not take an email', async () => {
    expect(await failures({ email: 'new@example.com' })).toEqual(['email']);
  });
});
