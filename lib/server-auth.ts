import { cookies } from 'next/headers';
import { verifyToken } from './tokens.mjs';
import { q, getAuthSecret, publicUser } from '@/api/state.mjs';

export async function getStaffFromCookies() {
  try {
    const store = await cookies();
    const token = store.get('ov_session')?.value;
    if (!token) return null;
    const secret = await getAuthSecret();
    const payload = verifyToken(token, secret);
    if (!payload || payload.t !== 'staff') return null;
    const r = await q('SELECT * FROM users WHERE id = $1', [payload.uid]);
    const user = r.rows[0];
    if (!user || !user.active) return null;
    return publicUser(user);
  } catch {
    return null;
  }
}
