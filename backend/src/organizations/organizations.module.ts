import { Module } from '@nestjs/common';
import { OrganizationsService } from './organizations.service';
import { OrganizationsController } from './organizations.controller';
import { OrgAdminService } from './org-admin.service';
import { OrgSettingsService } from './org-settings.service';
import { OrgSettingsController } from './org-settings.controller';
import { CompanyProvisioner } from './company-provisioner.service';
import { AuditModule } from '../audit/audit.module';
import { EventsModule } from '../events/events.module';
import { InvitationsModule } from '../invitations/invitations.module';

@Module({
  imports: [AuditModule, EventsModule, InvitationsModule],
  providers: [OrganizationsService, OrgAdminService, OrgSettingsService, CompanyProvisioner],
  exports: [CompanyProvisioner],
  controllers: [OrgSettingsController, OrganizationsController],
})
export class OrganizationsModule {}
