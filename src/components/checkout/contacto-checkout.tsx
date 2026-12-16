"use client";

import {
  MAX_DEDICATORIA_LENGTH,
  TELEFONO_FORMATO_EJEMPLO,
  normalizeTelefono,
} from "@/lib/contacto-validation";

const tarjeta =
  "rounded-2xl border border-sand bg-white p-5 shadow-sm sm:p-6";

type Props = {
  disabled: boolean;
  telefono: string;
  onTelefonoChange: (value: string) => void;
  // Teléfono guardado en el perfil de la cuenta ("" si no tiene).
  telefonoPerfil: string;
  guardarEnPerfil: boolean;
  onGuardarEnPerfilChange: (value: boolean) => void;
  quiereTarjeta: boolean;
  onQuiereTarjetaChange: (value: boolean) => void;
  dedicatoria: string;
  onDedicatoriaChange: (value: string) => void;
};

// Teléfono de contacto y tarjeta con dedicatoria. Se muestran siempre en el
// checkout, sea cual sea la forma de entrega elegida.
export function ContactoCheckout({
  disabled,
  telefono,
  onTelefonoChange,
  telefonoPerfil,
  guardarEnPerfil,
  onGuardarEnPerfilChange,
  quiereTarjeta,
  onQuiereTarjetaChange,
  dedicatoria,
  onDedicatoriaChange,
}: Props) {
  const normalizado = normalizeTelefono(telefono);
  const invalido = telefono.trim() !== "" && normalizado === null;
  const perfilVacio = telefonoPerfil.trim() === "";
  const perfilActual = normalizeTelefono(telefonoPerfil) ?? telefonoPerfil.trim();
  const cambiaElPerfil = normalizado !== null && normalizado !== perfilActual;

  return (
    <>
      <div className={tarjeta}>
        <h2 className="font-semibold text-bark">Teléfono de contacto</h2>
        <p className="mt-2 text-sm text-cocoa">
          Lo usamos solo para coordinar la entrega o el retiro de tu pedido.
        </p>
        <label
          htmlFor="telefonoContacto"
          className="mt-4 block text-sm font-semibold text-bark"
        >
          Teléfono (preferentemente con WhatsApp)
        </label>
        <input
          id="telefonoContacto"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={25}
          required
          value={telefono}
          onChange={(event) => onTelefonoChange(event.target.value)}
          disabled={disabled}
          placeholder={TELEFONO_FORMATO_EJEMPLO}
          aria-invalid={invalido}
          aria-describedby="telefonoAyuda"
          className="mt-1.5 min-h-11 w-full rounded-xl border border-sand bg-white px-3 text-sm sm:max-w-xs"
        />
        {invalido ? (
          <p id="telefonoAyuda" role="alert" className="mt-2 text-xs text-rose-700">
            Ingresá el número con código de país, por ejemplo {TELEFONO_FORMATO_EJEMPLO}.
          </p>
        ) : (
          <p id="telefonoAyuda" className="mt-2 text-xs text-cocoa">
            Formato: {TELEFONO_FORMATO_EJEMPLO}
          </p>
        )}

        {cambiaElPerfil && perfilVacio ? (
          <p className="mt-3 text-xs text-cocoa">
            También lo guardaremos en tu perfil para tus próximas compras.
          </p>
        ) : null}
        {cambiaElPerfil && !perfilVacio ? (
          <label className="mt-3 flex min-h-11 cursor-pointer items-start gap-3 text-sm text-mocha">
            <input
              type="checkbox"
              checked={guardarEnPerfil}
              onChange={(event) => onGuardarEnPerfilChange(event.target.checked)}
              disabled={disabled}
              className="mt-0.5 size-4"
            />
            <span>
              Actualizar también el teléfono de mi perfil
              <span className="block text-xs text-cocoa">
                Ahora figura {perfilActual}. Destildalo si este número es de
                otra persona (por ejemplo, quien recibe el regalo).
              </span>
            </span>
          </label>
        ) : null}
      </div>

      <div className={tarjeta}>
        <h2 className="font-semibold text-bark">Tarjeta con dedicatoria</h2>
        <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 text-sm text-mocha">
          <input
            type="checkbox"
            checked={quiereTarjeta}
            onChange={(event) => onQuiereTarjetaChange(event.target.checked)}
            disabled={disabled}
            className="size-4"
          />
          Quiero agregar una tarjeta (es opcional)
        </label>
        {quiereTarjeta ? (
          <>
            <label
              htmlFor="dedicatoria"
              className="mt-3 block text-sm font-semibold text-bark"
            >
              Mensaje de la tarjeta
            </label>
            <textarea
              id="dedicatoria"
              rows={4}
              maxLength={MAX_DEDICATORIA_LENGTH}
              value={dedicatoria}
              onChange={(event) => onDedicatoriaChange(event.target.value)}
              disabled={disabled}
              placeholder="Para Ana: ¡feliz cumple! De Juan"
              className="mt-1.5 w-full rounded-xl border border-sand bg-white p-3 text-sm"
            />
            <p className="mt-1 flex justify-between gap-3 text-xs text-cocoa">
              <span>Podés firmarla con tu nombre.</span>
              <span>
                {dedicatoria.length}/{MAX_DEDICATORIA_LENGTH}
              </span>
            </p>
          </>
        ) : null}
      </div>
    </>
  );
}
