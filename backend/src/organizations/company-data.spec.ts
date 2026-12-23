import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Prisma } from '@prisma/client';
import { deleteCompany, UNLINKED_MODELS } from './company-data';

const schema = readFileSync(join(__dirname, '../../prisma/schema.prisma'), 'utf8').replace(/\r/g, '');
const models = [...schema.matchAll(/^model (\w+) \{\n([\s\S]*?)^\}/gm)].map(([, name, body]) => ({ name, body }));

it('covers every table that holds a company id but is not deleted with the company', () => {
  const unlinked = models
    .filter(({ body }) => /^\s+orgId\s/m.test(body) && !/^\s+\w+\s+Organization\??\s+@relation\([^\n]*onDelete: Cascade/m.test(body))
    .map(({ name }) => name[0].toLowerCase() + name.slice(1));
  expect(unlinked.sort()).toEqual([...UNLINKED_MODELS].sort());
});

it('deletes each of them for that company only, and the company last', async () => {
  const calls: { model: string; args: unknown }[] = [];
  const tx = new Proxy({}, {
    get: (_, model: string) => {
      const record = (args: unknown) => { calls.push({ model, args }); return Promise.resolve(); };
      return { deleteMany: record, delete: record };
    },
  });
  await deleteCompany(tx as Prisma.TransactionClient, 'o2');

  for (const model of UNLINKED_MODELS) expect(calls).toContainEqual({ model, args: { where: { orgId: 'o2' } } });
  expect(calls[0]).toEqual({ model: 'performanceReview', args: { where: { reviewee: { orgId: 'o2' } } } });
  expect(calls.at(-1)).toEqual({ model: 'organization', args: { where: { id: 'o2' } } });
});
