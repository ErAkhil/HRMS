import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { OWNER_PROTECTED, isOwnerAccount } from '../auth/owner-account';
import { checkManager, fullName } from './manager-check';
import { managerAssignRefusal } from './employee-edit.logic';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import type { AssignManagerDto } from './dto/assign-manager.dto';

/** Gives many people the same manager at once: all of them or, on any refusal, none. */
@Injectable()
export class EmployeeManagersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async assign(dto: AssignManagerDto, user: JwtPayload, ipAddress?: string) {
    const ids = [...new Set(dto.employeeIds)];
    const { people, manager } = await this.prisma.$transaction(async (tx) => {
      const people = await tx.employee.findMany({
        where: { id: { in: ids }, orgId: user.orgId },
        select: { id: true, firstName: true, lastName: true, user: { select: { role: true, email: true } } },
      });
      // Someone from another company reads as missing, so the answer doesn't reveal that they exist.
      if (people.length !== ids.length) throw new NotFoundException('Employee not found');
      if (people.some((p) => isOwnerAccount(p.user) && p.id !== user.employeeId)) throw new ForbiddenException(OWNER_PROTECTED);
      const refusal = managerAssignRefusal(people.map((p) => ({ id: p.id, role: p.user.role })), user);
      if (refusal) throw new ForbiddenException(refusal);
      const manager = await checkManager(tx, user.orgId, ids, dto.managerId);
      await tx.employee.updateMany({ where: { id: { in: ids }, orgId: user.orgId }, data: { managerId: manager?.id ?? null } });
      return { people, manager };
    });

    await this.audit.log(user, {
      action: 'employee.manager_changed',
      resource: people.length === 1 ? `Employee: ${fullName(people[0])}` : `${people.length} employees`,
      details: `Reports to ${fullName(manager)}: ${people.map(fullName).join(', ')}`,
      ipAddress,
    });
    return { updated: people.length };
  }
}
