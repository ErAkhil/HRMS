import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface GoogleTokenInfo {
  aud?: string;
  iss?: string;
  email?: string;
  email_verified?: string | boolean;
  exp?: string;
}

const GOOGLE_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);

// Google's tokeninfo endpoint checks the signature and expiry for us; we still must check that the
// token was issued to OUR client id, otherwise a token minted for any other Google app would work here.
@Injectable()
export class GoogleTokenVerifier {
  constructor(private readonly config: ConfigService) {}

  async verifiedEmail(idToken: string): Promise<string> {
    const clientId = this.config.get<string>('GOOGLE_CLIENT_ID');
    if (!clientId) throw new ServiceUnavailableException('Google sign-in is not configured');

    let info: GoogleTokenInfo;
    try {
      const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
      if (!res.ok) throw new UnauthorizedException('Invalid Google token');
      info = (await res.json()) as GoogleTokenInfo;
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      throw new ServiceUnavailableException('Could not reach Google to verify sign-in');
    }

    const verified = info.email_verified === true || info.email_verified === 'true';
    const notExpired = Number(info.exp ?? 0) * 1000 > Date.now();
    if (info.aud !== clientId || !GOOGLE_ISSUERS.has(info.iss ?? '') || !verified || !notExpired || !info.email) {
      throw new UnauthorizedException('Invalid Google token');
    }
    return info.email.toLowerCase();
  }
}
