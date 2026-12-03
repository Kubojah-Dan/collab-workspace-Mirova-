import type { Metadata } from 'next';
import './globals.css';
import './versions.css';
import PageLoader from '../components/page-loader';
export const metadata: Metadata = {
  title: 'Mirova — Bring your team’s best ideas to life',
  description: 'Collaborative documents and infinite whiteboards, together in one calm workspace.',
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body><PageLoader />{children}</body>
    </html>
  );
}
