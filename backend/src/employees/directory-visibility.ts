import type { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { hiddenFor } from './directory-visibility.logic';

/** Employee ids this viewer must not see in the directory, search or org chart (see hiddenFor()). */
export async function hiddenFromDirectory(prisma: Pick<PrismaService, 'user'>, viewer: JwtPayload): Promise<string[]> {
  if (viewer.role === 'HR_ADMIN' || viewer.role === 'SUPER_ADMIN') return [];
  const optedOut = await prisma.user.findMany({
    where: { orgId: viewer.orgId, preferences: { path: ['privacy', 'showInDirectory'], equals: false } },
    select: { employee: { select: { id: true, managerId: true } } },
  });
  return hiddenFor(viewer, optedOut.flatMap((u) => (u.employee ? [u.employee] : [])));
}
