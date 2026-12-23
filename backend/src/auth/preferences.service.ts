import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { Prisma } from '@prisma/client';
import { preferencesToStore, resolvePreferences, type UserPreferences } from './preferences.logic';
import type { UpdatePreferencesDto } from './dto/update-preferences.dto';

@Injectable()
export class PreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  async getForUser(userId: string): Promise<UserPreferences> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { preferences: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return resolvePreferences(user.preferences);
  }

  async updateForUser(userId: string, dto: UpdatePreferencesDto): Promise<UserPreferences> {
    return this.prisma.$transaction(async (tx) => {
      // Locked so a save here and another feature's write to the same column can't overwrite each other.
      const rows = await tx.$queryRaw<{ preferences: unknown }[]>`SELECT preferences FROM users WHERE id = ${userId} FOR UPDATE`;
      if (rows.length === 0) throw new NotFoundException('User not found');

      const stored = rows[0].preferences;
      const next = resolvePreferences(stored, dto as Partial<UserPreferences>);
      await tx.user.update({
        where: { id: userId },
        data: { preferences: preferencesToStore(stored, next) as Prisma.InputJsonObject },
      });
      return next;
    });
  }
}
