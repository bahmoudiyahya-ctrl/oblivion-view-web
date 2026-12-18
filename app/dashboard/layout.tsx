import { redirect } from 'next/navigation';
import { getStaffFromCookies } from '@/lib/server-auth';
import { getStateForUser } from '@/api/state.mjs';
import Provider from '@/dashboard/Provider';
import Shell from '@/components/Shell';

export const dynamic = 'force-dynamic';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getStaffFromCookies();
  if (!user) redirect('/login');
  const state = await getStateForUser(user.id);
  if (!state) redirect('/login');
  return (
    <Provider initialState={state}>
      <Shell>{children}</Shell>
    </Provider>
  );
}
