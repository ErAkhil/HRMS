import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import type { Socket } from 'socket.io';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { isId } from './socket-reach';

export function verifySocketToken(client: Socket, jwt: JwtService, config: ConfigService): JwtPayload | null {
  const authToken: unknown = client.handshake.auth?.token;
  const token = typeof authToken === 'string' ? authToken : client.handshake.headers.authorization?.split(' ')[1];
  const secret = config.get<string>('JWT_ACCESS_SECRET');
  if (!token || !secret) return null;

  try {
    const payload = jwt.verify<JwtPayload>(token, { secret });
    return isId(payload.sub) && isId(payload.orgId) ? payload : null;
  } catch {
    return null;
  }
}
