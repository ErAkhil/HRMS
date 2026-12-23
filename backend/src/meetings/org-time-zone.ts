import type { PrismaService } from '../prisma/prisma.service';

export async function orgTimeZone(prisma: PrismaService, orgId: string): Promise<string> {
  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { timezone: true } });
  return org?.timezone ?? 'Asia/Kolkata';
}
