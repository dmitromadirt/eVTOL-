import type { Metadata } from "next";
import "./globals.css";
import "./lab.css";

export const metadata: Metadata = {
  title: "Контур Н · Диспетчерская P01",
  description: "P01 · трек 04 · КОНТУР Н · НИУ МГСУ",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
