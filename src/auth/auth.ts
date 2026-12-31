import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { PrismaService } from '../db/prisma.service';
import { fail } from '../common/errors';
export const Public = () => SetMetadata('public', true);
@Injectable()
export class TokenVerifier {
  private readonly issuer = process.env.KEYCLOAK_ISSUER || 'http://localhost:8080/realms/rollrift';
  private readonly keys = createRemoteJWKSet(
    new URL(process.env.KEYCLOAK_JWKS_URL || this.issuer + '/protocol/openid-connect/certs'),
  );
  async verify(token: string) {
    const { payload } = await jwtVerify(token, this.keys, {
      issuer: this.issuer,
      audience: 'rollrift-api',
      algorithms: ['RS256'],
    });
    if (!payload.sub) throw Error('Subject ausente');
    return payload;
  }
}
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly verifier: TokenVerifier,
    private readonly db: PrismaService,
  ) {}
  async canActivate(context: ExecutionContext) {
    if (
      this.reflector.getAllAndOverride<boolean>('public', [
        context.getHandler(),
        context.getClass(),
      ])
    )
      return true;
    const req = context.switchToHttp().getRequest();
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token) fail(401, 'UNAUTHENTICATED', 'Entre para continuar.');
    let payload;
    try {
      payload = await this.verifier.verify(token);
    } catch {
      fail(401, 'UNAUTHENTICATED', 'Sessão inválida ou expirada.');
    }
    const subject = payload.sub!;
    const user = await this.db.user.upsert({
      where: { subject },
      create: {
        subject,
        email: String(payload.email || ''),
        name: String(payload.name || payload.preferred_username || 'Participante'),
      },
      update: {
        email: String(payload.email || ''),
        name: String(payload.name || payload.preferred_username || 'Participante'),
      },
    });
    req.user = {
      ...user,
      realmRoles: (payload.realm_access as { roles?: string[] } | undefined)?.roles || [],
    };
    return true;
  }
}
