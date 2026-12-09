import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';

const PRISMA_STATUS: Record<string, [number, string]> = {
  P2002: [HttpStatus.CONFLICT, 'A record with these details already exists'],
  P2025: [HttpStatus.NOT_FOUND, 'Record not found'],
  P2003: [HttpStatus.BAD_REQUEST, 'Referenced record does not exist'],
};

// code/requiredPlan let clients react to specific denials (PASSWORD_CHANGE_REQUIRED, PLAN_REQUIRED).
type Described = { status: number; message: string; details?: string[]; code?: string; requiredPlan?: string };

const stringField = (body: object, key: string) => {
  const value = (body as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : undefined;
};

function describeHttp(exception: HttpException): Described {
  const status = exception.getStatus();
  const body = exception.getResponse();
  // ValidationPipe puts the per-field messages in body.message; surface them instead of "Bad Request Exception".
  const raw = typeof body === 'object' && body !== null ? (body as { message?: unknown }).message : body;
  if (Array.isArray(raw)) {
    const details = raw.map(String);
    return { status, message: details[0] ?? exception.message, details };
  }
  const extra = typeof body === 'object' && body !== null
    ? { code: stringField(body, 'code'), requiredPlan: stringField(body, 'requiredPlan') }
    : {};
  return { status, message: typeof raw === 'string' ? raw : exception.message, ...extra };
}

function describe(exception: unknown): Described {
  if (exception instanceof HttpException) return describeHttp(exception);
  if (exception instanceof Prisma.PrismaClientKnownRequestError && PRISMA_STATUS[exception.code]) {
    const [status, message] = PRISMA_STATUS[exception.code];
    return { status, message };
  }
  return { status: HttpStatus.INTERNAL_SERVER_ERROR, message: 'Internal server error' };
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const { status, message, details, code, requiredPlan } = describe(exception);

    // Never send internal error text (SQL, file paths) to clients; log it server-side instead.
    if (status >= 500) {
      this.logger.error(
        `${request.method} ${request.url} -> ${status}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    response.status(status).json({
      error: message,
      ...(details && details.length > 1 && { details }),
      ...(code && { code }),
      ...(requiredPlan && { requiredPlan }),
      statusCode: status,
      path: request.url,
    });
  }
}
