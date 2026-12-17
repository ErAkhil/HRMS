import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { extractIp } from '../common/utils/extract-ip';
import { ActivityLogService } from './activity-log.service';

const READS = new Set(['GET', 'HEAD', 'OPTIONS']);
// Token refreshes and live form previews are background chatter, not actions anyone took.
const SKIP = [/\/auth\/refresh$/, /\/leave\/preview$/, /\/health/];
// The only routes where a typed-in email may name the person, since nobody is signed in yet.
const SIGN_IN = /\/auth\/(login|forgot-password)$/;

/**
 * Logs every change request once the response is sent: by then guards have set req.user and
 * Express has matched the route, so the log keeps the route pattern (":id") rather than real ids, and never the body.
 */
@Injectable()
export class ActivityLogMiddleware implements NestMiddleware {
  constructor(private readonly activity: ActivityLogService) {}

  use(req: Request & { user?: JwtPayload }, res: Response, next: NextFunction) {
    if (READS.has(req.method)) return next();
    res.on('finish', () => {
      const route: unknown = req.route;
      const pattern = route && typeof route === 'object' && 'path' in route && typeof route.path === 'string' ? req.baseUrl + route.path : null;
      const path = pattern ?? req.originalUrl.split('?')[0];
      if (SKIP.some((r) => r.test(path))) return;
      const body: unknown = req.body;
      const typedEmail = SIGN_IN.test(path) && body && typeof body === 'object' && 'email' in body && typeof body.email === 'string' ? body.email : null;
      const email = req.user?.email ?? typedEmail;
      if (!email) return;
      void this.activity.record({
        orgId: req.user?.orgId ?? null,
        userId: req.user?.sub ?? null,
        email: email.slice(0, 254),
        method: req.method,
        path: pattern ?? 'unmatched route',
        status: res.statusCode,
        ipAddress: extractIp(req),
      });
    });
    next();
  }
}
