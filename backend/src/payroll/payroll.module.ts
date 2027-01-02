import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { PayrollService } from './payroll.service';
import { PayrollController } from './payroll.controller';
import { PayrollSettingsService } from './payroll-settings.service';
import { PayrollStatutoryService } from './payroll-statutory.service';
import { RunFilingsService } from './filings/run-filings.service';
import { TdsChallanService } from './filings/tds-challan.service';
import { TdsReturnService } from './filings/tds-return.service';

@Module({
  imports: [AuditModule],
  providers: [PayrollService, PayrollSettingsService, PayrollStatutoryService, RunFilingsService, TdsChallanService, TdsReturnService],
  exports: [PayrollSettingsService],
  controllers: [PayrollController],
})
export class PayrollModule {}
