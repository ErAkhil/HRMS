import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { CareersController } from './careers.controller';
import { CareersService } from './careers.service';

@Module({
  imports: [AuditModule],
  providers: [CareersService],
  controllers: [CareersController],
})
export class CareersModule {}
