import type { Metadata } from "next";
import { Ubuntu } from "next/font/google";
import "./globals.css";

const ubuntu = Ubuntu({
  subsets: ["latin"],
  weight: ["300", "400", "500", "700"],
  variable: "--font-ubuntu",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Cursos Inteligencia Artificial — Campus EsencIA",
  description:
    "Campus virtual de Cursos Inteligencia Artificial. Curso Alfabetización en Inteligencia Artificial (EsencIA).",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`h-full antialiased ${ubuntu.variable}`}>
      <body
        className={`${ubuntu.className} min-h-full flex flex-col bg-slate-50 text-slate-900`}
      >
        {children}
      </body>
    </html>
  );
}
