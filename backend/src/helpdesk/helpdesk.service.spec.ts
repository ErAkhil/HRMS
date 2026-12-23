import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { PrismaService } from '../prisma/prisma.service';
import { HelpdeskService } from './helpdesk.service';

const as = (role: JwtPayload['role'], employeeId: string | null, orgId = 'o1') => ({ sub: 'u', orgId, employeeId, role }) as JwtPayload;
const raiser = as('EMPLOYEE', 'raiser');
const hr = as('HR_ADMIN', 'hr1');
const ticketRow = { id: 't1', status: 'OPEN', resolvedAt: null, raisedById: 'raiser' };

function setup(found: typeof ticketRow | null = ticketRow) {
  const ticket = {
    // Mimics the database: a ticket of org o1 is found only when the query asks for o1.
    findFirst: jest.fn().mockImplementation(({ where }: { where: { orgId: string } }) => Promise.resolve(where.orgId === 'o1' ? found : null)),
    findUniqueOrThrow: jest.fn().mockResolvedValue({ ...found, comments: [] }),
    findMany: jest.fn().mockResolvedValue([]),
    count: jest.fn().mockResolvedValue(0),
    groupBy: jest.fn().mockResolvedValue([{ status: 'OPEN', _count: { _all: 7 } }]),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    update: jest.fn(),
    aggregate: jest.fn().mockResolvedValue({ _max: { number: 41 } }),
    create: jest.fn().mockImplementation(({ data }: { data: object }) => Promise.resolve(data)),
  };
  const ticketComment = { create: jest.fn() };
  const employee = { findFirst: jest.fn(), findMany: jest.fn() };
  const prisma = { ticket, ticketComment, employee, $transaction: jest.fn() };
  prisma.$transaction.mockImplementation((fn: (tx: typeof prisma) => unknown) => fn(prisma));
  return { service: new HelpdeskService(prisma as unknown as PrismaService), ticket, ticketComment, employee, prisma };
}

const commentsWhere = (fn: jest.Mock, call: number) =>
  (fn.mock.calls[call] as [{ include: { comments: { where: unknown } } }])[0].include.comments.where;

describe('HelpdeskService access', () => {
  it('hides a ticket from an employee who did not raise it', async () => {
    const { service } = setup();
    await expect(service.get('t1', as('EMPLOYEE', 'someone-else'))).rejects.toThrow(NotFoundException);
  });

  it('gives a manager no special access', async () => {
    const { service } = setup();
    await expect(service.get('t1', as('MANAGER', 'boss'))).rejects.toThrow(NotFoundException);
  });

  it('hides a ticket from HR of another company', async () => {
    const { service, ticket } = setup();
    await expect(service.get('t1', as('HR_ADMIN', 'hr9', 'o2'))).rejects.toThrow(NotFoundException);
    expect(ticket.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 't1', orgId: 'o2' } }));
  });

  it('shows the raiser only public comments, HR every comment', async () => {
    const { service, ticket } = setup();
    await expect(service.get('t1', raiser)).resolves.toMatchObject({ isHr: false, allowedMoves: ['CLOSED'] });
    expect(commentsWhere(ticket.findUniqueOrThrow, 0)).toEqual({ internal: false });
    await service.get('t1', hr);
    expect(commentsWhere(ticket.findUniqueOrThrow, 1)).toEqual({});
  });

  it('refuses an internal note from the raiser', async () => {
    const { service, ticketComment } = setup();
    await expect(service.comment('t1', { body: 'psst', internal: true }, raiser)).rejects.toThrow(ForbiddenException);
    expect(ticketComment.create).not.toHaveBeenCalled();
  });

  it('lets the raiser comment, never as internal', async () => {
    const { service, ticketComment } = setup();
    await service.comment('t1', { body: ' Any update? ' }, raiser);
    expect(ticketComment.create).toHaveBeenCalledWith(expect.objectContaining({ data: { ticketId: 't1', authorId: 'raiser', body: 'Any update?', internal: false } }));
  });
});

describe('HelpdeskService changes', () => {
  it('numbers a new ticket after the company’s highest', async () => {
    const { service, ticket } = setup();
    await expect(service.raise({ category: 'IT', subject: 'VPN', description: 'VPN fails' }, raiser)).resolves.toMatchObject({ number: 42, orgId: 'o1', priority: 'MEDIUM' });
    expect(ticket.aggregate).toHaveBeenCalledWith({ where: { orgId: 'o1' }, _max: { number: true } });
  });

  it('retries when two tickets take the same number', async () => {
    const { service, ticket } = setup();
    ticket.create.mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }));
    await expect(service.raise({ category: 'IT', subject: 'VPN', description: 'VPN fails' }, raiser)).resolves.toMatchObject({ number: 42 });
    expect(ticket.create).toHaveBeenCalledTimes(2);
  });

  it('refuses to raise a ticket without an employee profile', async () => {
    const { service } = setup();
    await expect(service.raise({ category: 'IT', subject: 'VPN', description: 'VPN fails' }, as('SUPER_ADMIN', null))).rejects.toThrow(BadRequestException);
  });

  it('refuses assigning to someone who is not an HR admin of the company', async () => {
    const { service, employee, ticket } = setup();
    employee.findFirst.mockResolvedValue(null);
    await expect(service.assign('t1', { assigneeId: 'plain-employee' }, hr)).rejects.toThrow(BadRequestException);
    expect(employee.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'plain-employee', orgId: 'o1', isActive: true, user: { role: { in: ['HR_ADMIN', 'SUPER_ADMIN'] }, isActive: true } },
    }));
    expect(ticket.update).not.toHaveBeenCalled();
  });

  it('refuses a status move the raiser may not make', async () => {
    const { service, ticket } = setup();
    await expect(service.setStatus('t1', { status: 'RESOLVED' }, raiser)).rejects.toThrow(ForbiddenException);
    expect(ticket.updateMany).not.toHaveBeenCalled();
  });

  it('stamps resolvedAt when HR resolves, guarded on the current status', async () => {
    const { service, ticket } = setup();
    await service.setStatus('t1', { status: 'RESOLVED' }, hr);
    expect(ticket.updateMany).toHaveBeenCalledWith({
      where: { id: 't1', orgId: 'o1', status: 'OPEN' },
      data: { status: 'RESOLVED', resolvedAt: expect.any(Date) as Date },
    });
  });

  it('turns a lost race into a 409', async () => {
    const { service, ticket } = setup();
    ticket.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.setStatus('t1', { status: 'CLOSED' }, raiser)).rejects.toThrow(ConflictException);
  });

  it('counts the queue by status over the whole company', async () => {
    const { service, ticket } = setup();
    const result = await service.queue({ status: 'RESOLVED', assignee: 'none', search: '#12' }, hr);
    expect(result.counts).toMatchObject({ OPEN: 7, CLOSED: 0 });
    expect(ticket.groupBy).toHaveBeenCalledWith(expect.objectContaining({ where: { orgId: 'o1' } }));
    expect((ticket.findMany.mock.calls[0] as [{ where: { AND: unknown } }])[0].where.AND).toEqual(expect.arrayContaining([{ orgId: 'o1' }, { status: 'RESOLVED' }, { assigneeId: null }]));
  });
});
