import type { Metadata } from "next";
import { Lato } from "next/font/google";
import Providers from "./providers";
import "./globals.css";

// Latin letters and digits; Korean falls back to the system font (globals.css).
const lato = Lato({ subsets: ["latin"], weight: ["400", "700", "900"], variable: "--font-lato" });

export const metadata: Metadata = {
  title: "빌라 실거래가 지도",
  description: "연립·다세대(빌라) 매매 실거래가를 지도에서 확인하세요.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${lato.variable} h-full antialiased`}>
      <body className="min-h-full">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
