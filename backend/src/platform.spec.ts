import type { Request } from 'express';
import { vi } from 'vitest';
import { clientAddress, siteUrl } from './platform.js';

describe('platform', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('utilise l’adresse de Vercel quand FRONTEND_URL est resté local', () => {
    vi.stubEnv('FRONTEND_URL', 'http://localhost:4200');
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', undefined);
    expect(siteUrl()).toBe('http://localhost:4200');
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'exemple.vercel.app');
    expect(siteUrl()).toBe('https://exemple.vercel.app');
    vi.stubEnv('FRONTEND_URL', 'https://exemple.ma/');
    expect(siteUrl()).toBe('https://exemple.ma');
  });

  it('ne croit l’adresse annoncée que sur Vercel', () => {
    const request = { headers: { 'x-vercel-forwarded-for': '1.2.3.4' }, ip: '9.9.9.9' } as unknown as Request;
    vi.stubEnv('VERCEL', undefined);
    expect(clientAddress(request)).toBe('9.9.9.9');
    vi.stubEnv('VERCEL', '1');
    expect(clientAddress(request)).toBe('1.2.3.4');
  });
});
