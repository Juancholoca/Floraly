import type { Metadata } from "next";

import { CartHydration } from "@/components/layout/cart-hydration";
import "./globals.css";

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
    <html lang="es">
      <body>
        <CartHydration />
        {children}
      </body>
    </html>
  );
}
