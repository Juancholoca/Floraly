import { NEGOCIO } from "@/lib/negocio";

export function Contacto() {
  const { direccion, horarios, whatsapp, instagram, email } = NEGOCIO;

  return (
    <footer
      id="contacto"
      className="font-sans-ref bg-bark px-6 py-12 text-sm text-sand"
    >
      <div className="mx-auto flex max-w-7xl flex-col items-center gap-6 text-center">
        <div>
          <p className="font-serif-ref text-3xl font-bold italic text-gold">
            Floraly
          </p>
          <p className="mt-1 text-xs uppercase tracking-[0.3em] text-cocoa">
            florería · Villa Crespo
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-x-8 gap-y-3 text-[#C4B5AC]">
          <span>{direccion}</span>
          {horarios && <span>{horarios}</span>}
        </div>

        <div className="flex flex-wrap justify-center gap-x-6 gap-y-2">
          {whatsapp && (
            <a
              className="text-gold-light underline-offset-4 transition-colors hover:text-gold hover:underline"
              href={`https://wa.me/${whatsapp}`}
              target="_blank"
              rel="noreferrer"
            >
              Consultas por WhatsApp
            </a>
          )}
          {instagram && (
            <a
              className="text-gold-light underline-offset-4 transition-colors hover:text-gold hover:underline"
              href={instagram}
              target="_blank"
              rel="noreferrer"
            >
              Instagram
            </a>
          )}
          <a
            className="text-gold-light underline-offset-4 transition-colors hover:text-gold hover:underline"
            href={`mailto:${email}`}
          >
            {email}
          </a>
        </div>

        <p className="w-full border-t border-[#3D2820] pt-6 text-xs text-[#6B5550]">
          © 2026 Floraly. Todos los derechos reservados.
        </p>
      </div>
    </footer>
  );
}
