import { Module } from '@nestjs/common';
import { EmployeesService } from './employees.service';
import { EmployeesController } from './employees.controller';
import { LeaveModule } from '../leave/leave.module';
import { AuditModule } from '../audit/audit.module';
import { EmployeeManagersService } from './employee-managers.service';
import { EmployeeAccountsService } from './employee-accounts.service';
import { EmployeeImportService } from './employee-import.service';
import { EmployeeImportController } from './employee-import.controller';
import { SalaryHistoryService } from './salary-history.service';
import { SalaryScheduler } from './salary.scheduler';

@Module({
  imports: [LeaveModule, AuditModule],
  providers: [EmployeesService, EmployeeManagersService, EmployeeAccountsService, EmployeeImportService, SalaryHistoryService, SalaryScheduler],
  controllers: [EmployeeImportController, EmployeesController],
  exports: [EmployeesService],
})
export class EmployeesModule {}
