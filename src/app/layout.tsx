import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cursos Inteligencia Artificial — Campus EsencIA",
  description:
    "Campus virtual de Cursos Inteligencia Artificial. Curso Alfabetización en Inteligencia Artificial (EsencIA).",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900">
        {children}
      </body>
    </html>
  );
}
