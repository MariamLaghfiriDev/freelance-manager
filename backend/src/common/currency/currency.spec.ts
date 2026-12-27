import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateMeDto } from '../../users/dto/update-me.dto';
import { CreateProjectDto } from '../../projects/dto/create-project.dto';
import { UpdateInvoiceDto } from '../../invoices/dto/update-invoice.dto';

const fails = async (dto: new () => object, body: object) =>
  (await validate(plainToInstance(dto, body))).map((e) => e.property);

describe('currency fields (roadmap 5.4)', () => {
  it('the setting takes a listed currency, not another code or null', async () => {
    expect(await fails(UpdateMeDto, { currency: 'EUR' })).toEqual([]);
    expect(await fails(UpdateMeDto, { currency: 'XYZ' })).toEqual(['currency']);
    expect(await fails(UpdateMeDto, { currency: 'eur' })).toEqual(['currency']);
    expect(await fails(UpdateMeDto, { currency: null })).toEqual(['currency']);
  });

  it('a new project may leave it out, or name a listed one', async () => {
    const project = {
      title: 'P',
      clientId: '6f1c1c4e-0b9e-4a51-9a39-1f0d1c1d1e1f',
    };
    expect(await fails(CreateProjectDto, project)).toEqual([]);
    expect(
      await fails(CreateProjectDto, { ...project, currency: 'CHF' }),
    ).toEqual([]);
    expect(
      await fails(CreateProjectDto, { ...project, currency: 'BTC' }),
    ).toEqual(['currency']);
  });

  it("an invoice's currency can't be cleared", async () => {
    expect(await fails(UpdateInvoiceDto, { currency: null })).toEqual([
      'currency',
    ]);
  });
});
