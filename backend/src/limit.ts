import { type CanActivate, type ExecutionContext, HttpException, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { clientAddress } from './platform.js';

// Remplace @nestjs/throttler : ce paquet CommonJS charge NestJS 12 (ESM) avec require(), ce que Vercel refuse.
const WINDOW_MS = 60_000;
const DEFAULT_LIMIT = 20;
const MAX_ENTRIES = 10_000;

// Nombre de requêtes par minute et par visiteur sur une route.
export const Limit = (perMinute: number) => SetMetadata('limite', perMinute);

// Le compte est gardé en mémoire : il est propre à chaque instance du serveur.
@Injectable()
export class VisitorLimit implements CanActivate {
  private readonly visits = new Map<string, { count: number; end: number }>();

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const route = `${context.getClass().name}.${context.getHandler().name}`;
    const limit = this.reflector.getAllAndOverride<number>('limite', [context.getHandler(), context.getClass()]);
    const key = `${route} ${clientAddress(http.getRequest<Request>())}`;
    const now = Date.now();

    let visit = this.visits.get(key);
    if (!visit || visit.end <= now) {
      if (this.visits.size >= MAX_ENTRIES) this.forgetOld(now);
      visit = { count: 0, end: now + WINDOW_MS };
      this.visits.set(key, visit);
    }
    if (++visit.count <= (limit ?? DEFAULT_LIMIT)) return true;

    http.getResponse<Response>().setHeader('Retry-After', Math.ceil((visit.end - now) / 1000));
    throw new HttpException('Trop de demandes.', 429);
  }

  private forgetOld(now: number): void {
    for (const [key, visit] of this.visits) if (visit.end <= now) this.visits.delete(key);
  }
}
