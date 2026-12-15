"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";

import { getAuthNavigationLink } from "@/lib/auth-navigation";

type AuthLinksProps = {
  authenticated: boolean;
  name?: string | null;
  role?: string | null;
};

const outlineClass =
  "font-sans-ref inline-flex min-h-11 items-center justify-center rounded-full border border-gold/60 px-4 text-xs font-semibold uppercase tracking-wider text-gold-dark transition hover:bg-gold hover:text-white";

export function AuthLinks({ authenticated, name, role }: AuthLinksProps) {
  if (authenticated) {
    const navigationLink = getAuthNavigationLink(role);

    return (
      <div className="flex flex-wrap items-center gap-2">
        {navigationLink ? (
          <Link href={navigationLink.href} className={outlineClass}>
            {navigationLink.label}
          </Link>
        ) : null}
        {name ? (
          <span className="font-sans-ref hidden max-w-32 truncate text-sm text-cocoa sm:block">
            {name}
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => signOut({ callbackUrl: "/" })}
          className={outlineClass}
        >
          Cerrar sesión
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link href="/login" className={outlineClass}>
        Ingresar
      </Link>
      <Link
        href="/registro"
        className="gold-btn-ref font-sans-ref inline-flex min-h-11 items-center justify-center rounded-full px-4 text-xs font-semibold uppercase tracking-wider"
      >
        Registrarme
      </Link>
    </div>
  );
}
