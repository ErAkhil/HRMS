import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type TicketStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { paging } from '../common/utils/paging';
import { allowedMoves, commentRefusal, isHrRole, resolvedAtAfter, type TicketActor } from './helpdesk.logic';
import {
  ASSIGNED_TO_ME, UNASSIGNED,
  type AssignTicketDto, type MyTicketsQueryDto, type RaiseTicketDto, type TicketCommentDto, type TicketQueueQueryDto, type TicketStatusDto,
} from './dto/ticket.dto';

const person = { select: { id: true, firstName: true, lastName: true } } as const;
const listInclude = { raisedBy: person, assignee: person, _count: { select: { comments: true } } } as const;
const HR_ROLES = ['HR_ADMIN', 'SUPER_ADMIN'] as const;
const NUMBER_ATTEMPTS = 4;

const isUniqueClash = (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';

function employeeOf(user: JwtPayload): string {
  if (!user.employeeId) throw new BadRequestException('No employee profile is linked to your account');
  return user.employeeId;
}

@Injectable()
export class HelpdeskService {
  constructor(private readonly prisma: PrismaService) {}

  async raise(dto: RaiseTicketDto, user: JwtPayload) {
    const raisedById = employeeOf(user);
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          const { _max } = await tx.ticket.aggregate({ where: { orgId: user.orgId }, _max: { number: true } });
          return tx.ticket.create({
            data: {
              orgId: user.orgId,
              number: (_max.number ?? 0) + 1,
              raisedById,
              category: dto.category,
              priority: dto.priority ?? 'MEDIUM',
              subject: dto.subject.trim(),
              description: dto.description.trim(),
            },
          });
        });
      } catch (err) {
        // Two tickets raised at the same moment can pick the same number; the unique index makes one retry.
        if (!isUniqueClash(err)) throw err;
        if (attempt >= NUMBER_ATTEMPTS) throw new ConflictException('Many tickets were raised at once; please try again');
      }
    }
  }

  async mine(query: MyTicketsQueryDto, user: JwtPayload) {
    const raisedById = employeeOf(user);
    const { window, ...position } = paging(query);
    const where: Prisma.TicketWhereInput = { orgId: user.orgId, raisedById, ...(query.status ? { status: query.status } : {}) };
    const [items, total] = await Promise.all([
      this.prisma.ticket.findMany({ where, include: listInclude, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], ...window }),
      this.prisma.ticket.count({ where }),
    ]);
    return { items, total, ...position };
  }

  async queue(query: TicketQueueQueryDto, user: JwtPayload) {
    const { window, ...position } = paging(query);
    const where: Prisma.TicketWhereInput = { AND: [{ orgId: user.orgId }, ...this.filters(query, user)] };
    const [items, total, groups] = await Promise.all([
      this.prisma.ticket.findMany({ where, include: listInclude, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...window }),
      this.prisma.ticket.count({ where }),
      this.prisma.ticket.groupBy({ by: ['status'], where: { orgId: user.orgId }, _count: { _all: true } }),
    ]);
    const counts: Record<TicketStatus, number> = { OPEN: 0, IN_PROGRESS: 0, WAITING: 0, RESOLVED: 0, CLOSED: 0 };
    for (const g of groups) counts[g.status] = g._count._all;
    return { items, total, ...position, counts };
  }

  private filters({ status, category, priority, assignee, search }: TicketQueueQueryDto, user: JwtPayload): Prisma.TicketWhereInput[] {
    const words = search?.trim().replace(/^#/, '').split(/\s+/).filter(Boolean) ?? [];
    let assigneeId: string | null | undefined;
    if (assignee === UNASSIGNED) assigneeId = null;
    else if (assignee === ASSIGNED_TO_ME) assigneeId = user.employeeId ?? '-';
    else assigneeId = assignee;
    return [
      ...(status ? [{ status }] : []),
      ...(category ? [{ category }] : []),
      ...(priority ? [{ priority }] : []),
      ...(assigneeId !== undefined ? [{ assigneeId }] : []),
      ...words.map((word) => {
        const contains = { contains: word, mode: 'insensitive' as const };
        const number = /^\d{1,9}$/.test(word) ? [{ number: Number(word) }] : [];
        return { OR: [...number, { subject: contains }, { raisedBy: { firstName: contains } }, { raisedBy: { lastName: contains } }] };
      }),
    ];
  }

  async get(id: string, user: JwtPayload) {
    const { ticket, actor } = await this.reach(id, user);
    const full = await this.prisma.ticket.findUniqueOrThrow({
      where: { id: ticket.id },
      include: {
        raisedBy: person,
        assignee: person,
        comments: {
          where: actor.isHr ? {} : { internal: false },
          include: { author: person },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    });
    return { ...full, allowedMoves: allowedMoves(full.status, actor), isHr: actor.isHr, isRaiser: actor.isRaiser };
  }

  async comment(id: string, dto: TicketCommentDto, user: JwtPayload) {
    const authorId = employeeOf(user);
    const { ticket, actor } = await this.reach(id, user);
    const internal = dto.internal ?? false;
    const refusal = commentRefusal(ticket.status, actor, internal);
    if (refusal) throw (internal && !actor.isHr ? new ForbiddenException(refusal) : new ConflictException(refusal));
    return this.prisma.ticketComment.create({
      data: { ticketId: ticket.id, authorId, body: dto.body.trim(), internal },
      include: { author: person },
    });
  }

  async setStatus(id: string, { status }: TicketStatusDto, user: JwtPayload) {
    const { ticket, actor } = await this.reach(id, user);
    if (!allowedMoves(ticket.status, actor).includes(status)) {
      throw new ForbiddenException(`You can't move this ticket from ${ticket.status} to ${status}`);
    }
    const { count } = await this.prisma.ticket.updateMany({
      where: { id: ticket.id, orgId: user.orgId, status: ticket.status },
      data: { status, resolvedAt: resolvedAtAfter(status, ticket.resolvedAt) },
    });
    if (count === 0) throw new ConflictException('Ticket was just updated by someone else; reload and try again');
    return this.get(id, user);
  }

  async assign(id: string, { assigneeId }: AssignTicketDto, user: JwtPayload) {
    const { ticket, actor } = await this.reach(id, user);
    if (!actor.isHr) throw new ForbiddenException('Only HR can assign tickets');
    if (assigneeId) {
      const assignee = await this.prisma.employee.findFirst({
        where: { id: assigneeId, orgId: user.orgId, isActive: true, user: { role: { in: [...HR_ROLES] }, isActive: true } },
        select: { id: true },
      });
      if (!assignee) throw new BadRequestException('Tickets can only be assigned to an active HR admin of your company');
    }
    await this.prisma.ticket.update({ where: { id: ticket.id }, data: { assigneeId } });
    return this.get(id, user);
  }

  /** HR admins of the company a ticket can be assigned to. */
  async assignees(user: JwtPayload) {
    const people = await this.prisma.employee.findMany({
      where: { orgId: user.orgId, isActive: true, user: { role: { in: [...HR_ROLES] }, isActive: true } },
      select: { id: true, firstName: true, lastName: true },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }, { id: 'asc' }],
    });
    return people.map((p) => ({ id: p.id, name: `${p.firstName} ${p.lastName}`.trim() }));
  }

  /** The ticket if the caller may see it: HR of its company, or the person who raised it. Anything else is "not found". */
  private async reach(id: string, user: JwtPayload): Promise<{ ticket: { id: string; status: TicketStatus; resolvedAt: Date | null; raisedById: string }; actor: TicketActor }> {
    const ticket = await this.prisma.ticket.findFirst({
      where: { id, orgId: user.orgId },
      select: { id: true, status: true, resolvedAt: true, raisedById: true },
    });
    const actor = { isHr: isHrRole(user.role), isRaiser: !!ticket && !!user.employeeId && ticket.raisedById === user.employeeId };
    if (!ticket || (!actor.isHr && !actor.isRaiser)) throw new NotFoundException('Ticket not found');
    return { ticket, actor };
  }
}
