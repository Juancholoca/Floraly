"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";

type AuthLinksProps = {
  authenticated: boolean;
  name?: string | null;
};

export function AuthLinks({ authenticated, name }: AuthLinksProps) {
  if (authenticated) {
    return (
      <div className="flex items-center gap-2">
        {name ? (
          <span className="hidden max-w-32 truncate text-sm text-emerald-100 sm:block">
            {name}
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => signOut({ callbackUrl: "/" })}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-white/30 px-3 text-sm font-semibold text-white transition hover:bg-white/10"
        >
          Cerrar sesión
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <Link
        href="/login"
        className="inline-flex min-h-11 items-center justify-center rounded-xl border border-white/30 px-3 text-sm font-semibold text-white transition hover:bg-white/10"
      >
        Ingresar
      </Link>
      <Link
        href="/registro"
        className="inline-flex min-h-11 items-center justify-center rounded-xl bg-white px-3 text-sm font-semibold text-emerald-900 transition hover:bg-emerald-50"
      >
        Registrarme
      </Link>
    </div>
  );
}
