import { Injectable } from '@nestjs/common';
import { PayrollStatutoryService } from '../payroll-statutory.service';
import { ecrFile } from './ecr.logic';
import { esiFile } from './esi.logic';
import { ptFile } from './pt.logic';
import type { FilingFile } from './filing-common.logic';

const BUILDERS = { ecr: ecrFile, esi: esiFile, pt: ptFile } as const;

export type RunFilingKind = keyof typeof BUILDERS;

/** The monthly EPFO, ESIC and professional tax files of one run. */
@Injectable()
export class RunFilingsService {
  constructor(private readonly statutory: PayrollStatutoryService) {}

  async file(kind: RunFilingKind, runId: string, orgId: string): Promise<FilingFile> {
    const { year, month, rows } = await this.statutory.filingRows(runId, orgId);
    return BUILDERS[kind](year, month, rows);
  }
}
