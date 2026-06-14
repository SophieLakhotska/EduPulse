import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as supertest from 'supertest';

const request = (supertest as any).default ?? supertest;

export function api(app: INestApplication) {
  return request(app.getHttpServer());
}

export async function signTokenFor(
  app: INestApplication,
  user: { id: string; email: string; globalRole: string },
): Promise<string> {
  const jwt = app.get(JwtService);
  const config = app.get(ConfigService);
  return jwt.signAsync(
    { sub: user.id, email: user.email, globalRole: user.globalRole } as object,
    {
      secret: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      expiresIn: '1h',
    } as any,
  );
}

export function authHeader(token: string) {
  return { Authorization: `Bearer ${token}` };
}
