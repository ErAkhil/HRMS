import { Module } from '@nestjs/common';
import { OrganizationsService } from './organizations.service';
import { OrganizationsController } from './organizations.controller';
import { OrgSettingsService } from './org-settings.service';
import { OrgSettingsController } from './org-settings.controller';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [AuditModule],
  providers: [OrganizationsService, OrgSettingsService],
  controllers: [OrgSettingsController, OrganizationsController],
})
export class OrganizationsModule {}
