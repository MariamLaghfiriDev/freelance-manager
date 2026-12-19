import { plainToInstance } from 'class-transformer';
import { validate, ValidationError } from 'class-validator';
import { UpdateClientDto } from '../../clients/dto/update-client.dto';
import { UpdateProjectDto } from '../../projects/dto/update-project.dto';
import { UpdateTaskDto } from '../../tasks/dto/update-task.dto';
import { UpdateExpenseDto } from '../../expenses/dto/update-expense.dto';
import { UpdateInvoiceDto } from '../../invoices/dto/update-invoice.dto';

/**
 * Roadmap 3.12: on PATCH, `null` clears an optional field and is refused for
 * a required one — a 400, never a 500 from a NOT NULL column.
 */
type Dto = new () => object;

async function check(
  dto: Dto,
  body: Record<string, unknown>,
): Promise<ValidationError[]> {
  return validate(plainToInstance(dto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
}

const failures = (errors: ValidationError[]) =>
  errors.map((e) => e.property).sort();

describe('PATCH null handling', () => {
  describe('clearable fields accept null', () => {
    it.each([
      [
        'client',
        UpdateClientDto,
        { email: null, phone: null, company: null, address: null, notes: null },
      ],
      [
        'project',
        UpdateProjectDto,
        { description: null, startDate: null, endDate: null, budget: null },
      ],
      ['task', UpdateTaskDto, { description: null, dueDate: null }],
      ['expense', UpdateExpenseDto, { category: null }],
      ['invoice', UpdateInvoiceDto, { notes: null, projectId: null }],
    ])('%s', async (_name, dto, body) => {
      expect(await check(dto as Dto, body)).toHaveLength(0);
    });
  });

  describe('required fields reject null', () => {
    it.each([
      ['client', UpdateClientDto, { fullName: null }, ['fullName']],
      [
        'project',
        UpdateProjectDto,
        { title: null, clientId: null, status: null },
        ['clientId', 'status', 'title'],
      ],
      [
        'task',
        UpdateTaskDto,
        { title: null, status: null },
        ['status', 'title'],
      ],
      [
        'expense',
        UpdateExpenseDto,
        { description: null, amount: null, date: null },
        ['amount', 'date', 'description'],
      ],
      [
        'invoice',
        UpdateInvoiceDto,
        { clientId: null, dueDate: null, items: null },
        ['clientId', 'dueDate', 'items'],
      ],
    ])('%s', async (_name, dto, body, expected) => {
      expect(failures(await check(dto as Dto, body))).toEqual(expected.sort());
    });
  });

  it('an empty body changes nothing and passes', async () => {
    expect(await check(UpdateClientDto, {})).toHaveLength(0);
  });

  it('a sent value is still validated', async () => {
    expect(failures(await check(UpdateClientDto, { email: 'nope' }))).toEqual([
      'email',
    ]);
    expect(failures(await check(UpdateClientDto, { fullName: '' }))).toEqual([
      'fullName',
    ]);
  });
});
