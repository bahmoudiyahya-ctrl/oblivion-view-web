import type { NextRequest } from 'next/server';

export const STAFF_COOKIE = 'ov_session';

export function json(data: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(headers || {}) },
  });
}

export function err(status: number, message: string): Response {
  return json({ error: message }, status);
}

export function staffCookie(token: string, maxAgeSeconds: number, secure = false): string {
  return `${STAFF_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure ? '; Secure' : ''}`;
}

export function clearStaffCookie(secure = false): string {
  return `${STAFF_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;
}

// True when the request reached us over HTTPS (directly or through a TLS-terminating proxy).
export function isHttps(req: Request): boolean {
  const xf = req.headers.get('x-forwarded-proto');
  if (xf) return xf.split(',')[0].trim().toLowerCase() === 'https';
  try { return new URL(req.url).protocol === 'https:'; } catch { return false; }
}

export function cookieValue(req: NextRequest, name: string): string {
  const c = req.cookies as unknown as { get?: (n: string) => { value?: string } | undefined };
  if (c && typeof c.get === 'function') return c.get(name)?.value || '';
  return '';
}

export async function readBody(req: Request): Promise<Record<string, any>> {
  try {
    const b = await req.json();
    return b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, any>) : {};
  } catch {
    return {};
  }
}

export function clientIp(req: Request): string {
  const xf = req.headers.get('x-forwarded-for');
  return (xf && xf.split(',')[0].trim()) || req.headers.get('x-real-ip') || 'local';
}

const attempts = new Map<string, number[]>();
export function rateLimited(key: string, max = 10, windowMs = 60000): boolean {
  const t = Date.now();
  const arr = (attempts.get(key) || []).filter((x) => t - x < windowMs);
  if (arr.length >= max) {
    attempts.set(key, arr);
    return true;
  }
  arr.push(t);
  attempts.set(key, arr);
  if (attempts.size > 5000) attempts.clear();
  return false;
}

export interface RouteCtx {
  req: NextRequest;
  params: Record<string, string>;
  body: Record<string, any>;
}

export function cleanString(v: unknown, max = 200): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}
