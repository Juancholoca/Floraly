"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { AuthLinks } from "@/components/auth/auth-links";
import { CartLink } from "@/components/layout/cart-link";

type SiteHeaderProps = {
  authenticated: boolean;
  name?: string | null;
  role?: string | null;
};

const navLinks = [
  { href: "/", label: "Inicio" },
  { href: "#catalogo", label: "Tienda" },
  { href: "#contacto", label: "Contacto" },
];

export function SiteHeader({ authenticated, name, role }: SiteHeaderProps) {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <>
      <div className="bg-bark py-2 text-center text-xs uppercase tracking-widest text-gold-light">
        ✦ Floraly · Villa Crespo, Buenos Aires ✦
      </div>

      <header
        className={`sticky top-0 z-50 border-b transition-all duration-300 ${
          scrolled
            ? "border-sand bg-cream/95 shadow-[0_2px_24px_rgba(44,24,16,0.07)] backdrop-blur-sm"
            : "border-transparent bg-cream"
        }`}
      >
        <nav
          aria-label="Navegación principal"
          className="mx-auto flex h-20 max-w-7xl items-center justify-between gap-4 px-6"
        >
          <Link href="/" className="flex flex-col items-start">
            <span className="font-serif-ref text-2xl font-bold italic leading-none tracking-wide text-gold">
              Floraly
            </span>
            <span className="font-sans-ref text-[9px] uppercase tracking-[0.25em] text-cocoa">
              florería · Villa Crespo
            </span>
          </Link>

          <ul className="font-sans-ref hidden items-center gap-8 md:flex">
            {navLinks.map(({ href, label }) => (
              <li key={href}>
                <a
                  href={href}
                  className="text-sm uppercase tracking-wider text-bark transition-colors duration-200 hover:text-gold"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>

          <div className="flex items-center gap-3">
            <CartLink />
            <div className="hidden md:block">
              <AuthLinks authenticated={authenticated} name={name} role={role} />
            </div>
            <button
              type="button"
              className="rounded-full p-2 text-bark md:hidden"
              onClick={() => setMenuOpen((open) => !open)}
              aria-label={menuOpen ? "Cerrar menú" : "Abrir menú"}
              aria-expanded={menuOpen}
            >
              <svg
                className="size-6"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.5}
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d={
                    menuOpen
                      ? "M6 18L18 6M6 6l12 12"
                      : "M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5"
                  }
                />
              </svg>
            </button>
          </div>
        </nav>

        {menuOpen ? (
          <div className="font-sans-ref flex flex-col gap-4 border-t border-sand bg-cream px-6 py-4 md:hidden">
            {navLinks.map(({ href, label }) => (
              <a
                key={href}
                href={href}
                onClick={() => setMenuOpen(false)}
                className="py-1 text-sm uppercase tracking-wider text-bark"
              >
                {label}
              </a>
            ))}
            <AuthLinks authenticated={authenticated} name={name} role={role} />
          </div>
        ) : null}
      </header>
    </>
  );
}
