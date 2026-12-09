import type { Metadata } from 'next';
import { Analytics } from '@vercel/analytics/react';
import '@focient/ui-tokens/theme-token.css';
import './globals.css';
import '../components/components.css';
import { HorizontalScrollManager } from '../components/primitive/HorizontalScrollManager';
import { TabTitleSynchronizer } from '../components/TabTitleSynchronizer';
import { FocientProvider } from '../state/focient-store';

export const metadata: Metadata = {
  title: 'FoCient',
  description: 'Intelligent daily focus management, Top 3 isolation, and guilt-free adaptive rescheduling ecosystem.',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    title: 'FoCient',
    statusBarStyle: 'default',
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icons/icon-192x192.png', type: 'image/png', sizes: '192x192' },
      { url: '/icons/icon-512x512.png', type: 'image/png', sizes: '512x512' },
      { url: '/brand/focient-logo.svg', type: 'image/svg+xml' },
    ],
    shortcut: '/icons/icon-192x192.png',
    apple: [
      { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
      { url: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' },
    ],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" className="scroll-smooth" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var l=localStorage.getItem('focient_language');if(l==='en'||l==='id'){document.documentElement.lang=l;}var t=localStorage.getItem('focient-theme')||'light';var d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d){document.documentElement.setAttribute('data-theme','dark');document.documentElement.classList.add('dark');}else{document.documentElement.removeAttribute('data-theme');document.documentElement.classList.remove('dark');}var m=document.querySelector('meta[name="theme-color"]');if(m){m.setAttribute('content',d?'#0B1120':'#F8FAFC');}}catch(e){/* storage unavailable */}})();`,
          }}
        />
        <link rel="manifest" href="/manifest.json" />
        <link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192x192.png" />
        <link rel="icon" type="image/png" sizes="512x512" href="/icons/icon-512x512.png" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
        <meta name="theme-color" content="#F8FAFC" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="FoCient" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-neutral-canvas text-neutral-text font-sans antialiased">
        <FocientProvider>
          <HorizontalScrollManager />
          <TabTitleSynchronizer />
          {children}
          <Analytics />
        </FocientProvider>
      </body>
    </html>
  );
}
