import type {Metadata, Viewport} from 'next';
import type {ReactNode} from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Voice Intelligence AI',
  description: 'Record, analyze, listen and ask questions about your meetings.',
};

export const viewport: Viewport = {
  colorScheme: 'light dark',
};

// Applies the saved (or system) theme before first paint, so there is no flash of the wrong theme.
const themeScript = `(() => {
  let theme = 'light';
  try {
    theme = localStorage.getItem('vi-theme') ||
      (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  } catch {}
  document.documentElement.dataset.theme = theme;
})();`;

export default function RootLayout({children}: Readonly<{children: ReactNode}>) {
  return (
    // data-theme is set by the script before React hydrates, so the attribute may differ from the server HTML.
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{__html: themeScript}} />
      </head>
      <body>{children}</body>
    </html>
  );
}
