import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'OBLIVION VIEW — Staff Control Deck',
  description: 'OBLIVION VIEW inspection backend and staff dashboard.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="ov-staff">{children}</body>
    </html>
  );
}
