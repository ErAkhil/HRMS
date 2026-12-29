import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { TaxController } from './tax.controller';
import { TaxContextService } from './tax-context.service';
import { TaxDeclarationsService } from './tax-declarations.service';
import { TaxPeopleService } from './tax-people.service';
import { TaxStatementService } from './tax-statement.service';

@Module({
  imports: [AuditModule],
  providers: [TaxContextService, TaxDeclarationsService, TaxPeopleService, TaxStatementService],
  controllers: [TaxController],
})
export class TaxModule {}
