import type { NextRequest } from 'next/server';
import { handleApi } from '@/api/router';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ path: string[] }> };

async function handler(req: NextRequest, ctx: Ctx): Promise<Response> {
  const { path } = await ctx.params;
  return handleApi(req, Array.isArray(path) ? path : []);
}

export { handler as GET, handler as POST, handler as PATCH, handler as PUT, handler as DELETE };
