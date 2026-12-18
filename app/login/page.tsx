import { redirect } from 'next/navigation';
import { getStaffFromCookies } from '@/lib/server-auth';
import LoginScreen from '@/components/LoginScreen';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const user = await getStaffFromCookies();
  if (user) redirect('/dashboard');
  return <LoginScreen />;
}
