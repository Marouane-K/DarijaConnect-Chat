import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { waitUntil } from '@vercel/functions';
import type { Request } from 'express';

// Ce qui change entre le PC et Vercel.

// Adresse publique du site. Sur Vercel, un FRONTEND_URL oublié sur « localhost » est ignoré.
export function siteUrl(): string {
  const chosen = process.env.FRONTEND_URL;
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const url = vercel && (!chosen || chosen.includes('localhost')) ? `https://${vercel}` : chosen || 'http://localhost:4200';
  return url.replace(/\/$/, '');
}

// Travail qui finit après la réponse : Vercel arrête le serveur dès qu'il n'attend plus rien.
export function background(work: Promise<unknown>): void {
  waitUntil(work);
}

// Vercel fixe cet en-tête lui-même ; ailleurs, un visiteur pourrait l'inventer.
export function clientAddress(request: Request): string {
  const header = process.env.VERCEL ? request.headers['x-vercel-forwarded-for'] : undefined;
  return (typeof header === 'string' && header.split(',')[0].trim()) || request.ip || 'inconnu';
}

// Limite par visiteur, et non par serveur intermédiaire.
@Injectable()
export class VisitorThrottler extends ThrottlerGuard {
  protected override async getTracker(request: Request): Promise<string> {
    return clientAddress(request);
  }
}
