import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { LettersController } from './letters.controller';
import { LettersService } from './letters.service';

@Module({
  imports: [AuditModule],
  providers: [DocumentsService, LettersService],
  controllers: [DocumentsController, LettersController],
})
export class DocumentsModule {}
