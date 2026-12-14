import type { Metadata } from "next";
import { Playfair_Display, Raleway } from "next/font/google";

import { CartHydration } from "@/components/layout/cart-hydration";
import { Contacto } from "@/components/layout/contacto";
import "./globals.css";

const playfairDisplay = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
});

const raleway = Raleway({
  variable: "--font-raleway",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Floraly",
  description: "Tienda de flores en Villa Crespo, Buenos Aires.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className={`${playfairDisplay.variable} ${raleway.variable}`}>
      <body>
        <CartHydration />
        {children}
        <Contacto />
      </body>
    </html>
  );
}
