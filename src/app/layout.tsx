import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SEXTANT — бортовая система аудита жизни",
  description:
    "Холодный старт, многоходовой скоринг с валидацией самообмана и Dual-View: граф 12 сфер и бортовой журнал Второго пилота.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru" className="dark">
      <body className="min-h-screen bg-background text-foreground">
        {children}
      </body>
    </html>
  );
}
