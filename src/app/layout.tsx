import type { Metadata } from "next";
import "./globals.css";
import { StoreProvider } from "@/store";

export const metadata: Metadata = {
  title: "Dream Capital | Web terminal",
  applicationName: "Dream Capital Web terminal",
  description:
    "Dream Capital trading workspace. Charts, watchlists, positions and trade history in one terminal.",
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="dark"
      data-mm-theme="dark"
      suppressHydrationWarning
    >
      <head>
        <link rel="preload" href="/fonts/dc/geist-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{var t=localStorage.getItem('mm-theme');if(t==='light'||t==='dark'){var r=document.documentElement;r.dataset.mmTheme=t;r.classList.toggle('dark',t==='dark');r.style.colorScheme=t;}}catch(e){}})();` }} />
      </head>
      <body className="bg-[var(--mm-bg)] text-[var(--mm-ink)] antialiased overflow-hidden">
        <StoreProvider>{children}</StoreProvider>
      </body>
    </html>
  );
}
