import { redirect } from 'next/navigation';
import { getStaffFromCookies } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const user = await getStaffFromCookies();
  redirect(user ? '/dashboard' : '/login');
}
