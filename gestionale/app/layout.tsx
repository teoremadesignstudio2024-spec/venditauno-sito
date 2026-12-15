import type { Metadata, Viewport } from "next";
import { Montserrat } from "next/font/google";
import "./globals.css";

const montserrat = Montserrat({
  variable: "--font-montserrat",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "UNO Gestionale", template: "%s · UNO Gestionale" },
  description: "Gestionale della rete UNO Real Estate",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#04060c",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="it" className={`${montserrat.variable} h-full`}>
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
