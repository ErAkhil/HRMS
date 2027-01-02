import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { UpdateBillingDetailsDto } from './update-billing-details.dto';

const parse = (body: Record<string, unknown>) => {
  const dto = plainToInstance(UpdateBillingDetailsDto, body);
  return { dto, errors: validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }).map((e) => e.property) };
};

describe('UpdateBillingDetailsDto', () => {
  it('trims, upper-cases the GSTIN and turns blanks into null', () => {
    const { dto, errors } = parse({ billingName: '  Acme Pvt Ltd ', billingAddress: '   ', gstin: ' 29abcde1234f1z5 ', billingStateCode: '' });
    expect(errors).toEqual([]);
    expect(dto).toEqual({ billingName: 'Acme Pvt Ltd', billingAddress: null, gstin: '29ABCDE1234F1Z5', billingStateCode: null });
  });

  it('refuses a malformed GSTIN, an unknown state, over-long text and unknown fields', () => {
    expect(parse({ gstin: '29ABCDE1234F1Y5' }).errors).toEqual(['gstin']);
    expect(parse({ billingStateCode: '99' }).errors).toEqual(['billingStateCode']);
    expect(parse({ billingName: 'x'.repeat(201) }).errors).toEqual(['billingName']);
    expect(parse({ billingAddress: 'x'.repeat(501) }).errors).toEqual(['billingAddress']);
    expect(parse({ pan: 'ABCDE1234F' }).errors).toEqual(['pan']);
  });
});
