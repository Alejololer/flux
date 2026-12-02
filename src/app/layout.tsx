import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Flux",
  description: "Tu ciclo, aprendido de ti.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#e0475f",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full">
        <main className="mx-auto max-w-md px-4 pt-6 pb-16">{children}</main>
      </body>
    </html>
  );
}
