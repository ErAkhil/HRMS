import { Module } from '@nestjs/common';
import { PayrollService } from './payroll.service';
import { PayrollController } from './payroll.controller';
import { PayrollSettingsService } from './payroll-settings.service';
import { PayrollStatutoryService } from './payroll-statutory.service';

@Module({
  providers: [PayrollService, PayrollSettingsService, PayrollStatutoryService],
  exports: [PayrollSettingsService],
  controllers: [PayrollController],
})
export class PayrollModule {}
