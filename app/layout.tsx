import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Astra: cyber-physical OT security monitor',
  description:
    'Concept prototype for Thermax InnoMax 2.0. A simulated plant shows how Astra tells cyber attacks from machine faults by comparing commands with physical behaviour.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#e7eaed',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
