import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { vi } from 'vitest';
import { Limit, VisitorLimit } from './limit.js';

class Routes {
  @Limit(2)
  strict() {}
  open() {}
}

describe('VisitorLimit', () => {
  const setHeader = vi.fn();
  const visit = (guard: VisitorLimit, route: 'strict' | 'open', ip: string) =>
    guard.canActivate({
      getClass: () => Routes,
      getHandler: () => Routes.prototype[route],
      switchToHttp: () => ({ getRequest: () => ({ headers: {}, ip }), getResponse: () => ({ setHeader }) }),
    } as unknown as ExecutionContext);

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('bloque un visiteur trop pressé, sans gêner les autres ni les autres routes', () => {
    const guard = new VisitorLimit(new Reflector());
    visit(guard, 'strict', '1.1.1.1');
    visit(guard, 'strict', '1.1.1.1');
    expect(() => visit(guard, 'strict', '1.1.1.1')).toThrow('Trop de demandes');
    expect(setHeader).toHaveBeenCalledWith('Retry-After', 60);
    expect(visit(guard, 'strict', '2.2.2.2')).toBe(true);
    expect(visit(guard, 'open', '1.1.1.1')).toBe(true);
  });

  it('laisse revenir le visiteur après une minute', () => {
    const guard = new VisitorLimit(new Reflector());
    visit(guard, 'strict', '1.1.1.1');
    visit(guard, 'strict', '1.1.1.1');
    vi.advanceTimersByTime(60_000);
    expect(visit(guard, 'strict', '1.1.1.1')).toBe(true);
  });

  it('accepte 20 requêtes par minute sans réglage', () => {
    const guard = new VisitorLimit(new Reflector());
    for (let i = 0; i < 20; i++) expect(visit(guard, 'open', '1.1.1.1')).toBe(true);
    expect(() => visit(guard, 'open', '1.1.1.1')).toThrow('Trop de demandes');
  });
});
