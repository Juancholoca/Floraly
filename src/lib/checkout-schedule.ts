export const CHECKOUT_TIME_ZONE = "America/Argentina/Buenos_Aires";
export const DAILY_ORDER_LIMIT = 30;
export const REQUIRED_SHIPPING_LEAD_TIME_MS = 24 * 60 * 60 * 1000;

// Horario del local: lunes a viernes de 10 a 20, sábados de 10 a 19, domingos cerrado.
export const DELIVERY_SLOTS = [
  { start: "10:00", end: "12:00", label: "10:00–12:00" },
  { start: "12:00", end: "14:00", label: "12:00–14:00" },
  { start: "14:00", end: "16:00", label: "14:00–16:00" },
  { start: "16:00", end: "18:00", label: "16:00–18:00" },
  { start: "18:00", end: "20:00", label: "18:00–20:00" },
] as const;

const SATURDAY_SLOTS = [
  ...DELIVERY_SLOTS.slice(0, 4),
  { start: "18:00", end: "19:00", label: "18:00–19:00" },
] as const;

export function getDeliverySlots(date: string) {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  if (day === 0) return [];
  return day === 6 ? SATURDAY_SLOTS : DELIVERY_SLOTS;
}

export type DeliverySlotStart = (typeof DELIVERY_SLOTS)[number]["start"];

type ZonedDateParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
};

type ScheduleError = {
  success: false;
  status: 400 | 409;
  code: string;
  error: string;
};

export type DeliveryScheduleValidation =
  | {
      success: true;
      fechaEntregaProgramada: Date;
      inicioDelDia: Date;
      inicioDelDiaSiguiente: Date;
    }
  | ScheduleError;

const zonedDateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: CHECKOUT_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function makeUtcDate(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
): Date {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, 0, 0);
  return date;
}

function getZonedParts(date: Date): ZonedDateParts {
  const parts = zonedDateTimeFormatter.formatToParts(date);
  const values = new Map(parts.map((part) => [part.type, part.value]));
  return {
    year: Number(values.get("year")),
    month: Number(values.get("month")),
    day: Number(values.get("day")),
    hour: Number(values.get("hour")),
    minute: Number(values.get("minute")),
  };
}

function parseCalendarDate(value: string): {
  year: number;
  month: number;
  day: number;
} | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = makeUtcDate(year, month, day);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() + 1 !== month ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

export function isValidCalendarDate(value: unknown): value is string {
  return typeof value === "string" && parseCalendarDate(value) !== null;
}

export function isDeliverySlotStart(value: unknown): value is DeliverySlotStart {
  return (
    typeof value === "string" &&
    DELIVERY_SLOTS.some((slot) => slot.start === value)
  );
}

function localDateTimeToInstant(
  date: string,
  time: string,
): Date | null {
  const parsedDate = parseCalendarDate(date);
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!parsedDate || !match) {
    return null;
  }

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const wallTime = makeUtcDate(
    parsedDate.year,
    parsedDate.month,
    parsedDate.day,
    hour,
    minute,
  ).getTime();
  let timestamp = wallTime;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const zoned = getZonedParts(new Date(timestamp));
    const representedWallTime = makeUtcDate(
      zoned.year,
      zoned.month,
      zoned.day,
      zoned.hour,
      zoned.minute,
    ).getTime();
    const adjustment = wallTime - representedWallTime;
    if (adjustment === 0) {
      return new Date(timestamp);
    }
    timestamp += adjustment;
  }

  const result = new Date(timestamp);
  const finalParts = getZonedParts(result);
  return finalParts.year === parsedDate.year &&
    finalParts.month === parsedDate.month &&
    finalParts.day === parsedDate.day &&
    finalParts.hour === hour &&
    finalParts.minute === minute
    ? result
    : null;
}

function addCalendarDays(value: string, days: number): string {
  const parsed = parseCalendarDate(value);
  if (!parsed) {
    throw new RangeError("La fecha de calendario no es válida.");
  }

  const date = makeUtcDate(parsed.year, parsed.month, parsed.day + days);
  return [
    String(date.getUTCFullYear()).padStart(4, "0"),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

export function getArgentinaCalendarDate(now = new Date()): string {
  const { year, month, day } = getZonedParts(now);
  return [
    String(year).padStart(4, "0"),
    String(month).padStart(2, "0"),
    String(day).padStart(2, "0"),
  ].join("-");
}

export function getArgentinaDayRange(date: string): {
  inicioDelDia: Date;
  inicioDelDiaSiguiente: Date;
} {
  const nextDate = addCalendarDays(date, 1);
  const inicioDelDia = localDateTimeToInstant(date, "00:00");
  const inicioDelDiaSiguiente = localDateTimeToInstant(nextDate, "00:00");
  if (!inicioDelDia || !inicioDelDiaSiguiente) {
    throw new RangeError("No se pudo calcular el día de entrega.");
  }

  return { inicioDelDia, inicioDelDiaSiguiente };
}

export function validateDeliverySchedule(
  fechaProgramada: unknown,
  franjaHoraria: unknown,
  tipoEntrega: "ENVIO" | "RETIRO_LOCAL",
  now = new Date(),
  tienePersonalizados = false,
): DeliveryScheduleValidation {
  if (
    !isValidCalendarDate(fechaProgramada) ||
    !isDeliverySlotStart(franjaHoraria)
  ) {
    return {
      success: false,
      status: 400,
      code: "AGENDA_INVALIDA",
      error: "Seleccioná una fecha y una franja horaria válidas.",
    };
  }

  if (fechaProgramada < getArgentinaCalendarDate(now)) {
    return {
      success: false,
      status: 409,
      code: "FECHA_PASADA",
      error: "La fecha seleccionada ya pasó. Elegí otra fecha.",
    };
  }

  const slot = getDeliverySlots(fechaProgramada).find(
    (candidate) => candidate.start === franjaHoraria,
  );
  if (!slot) {
    return {
      success: false,
      status: 409,
      code: "LOCAL_CERRADO",
      error: "El local está cerrado los domingos. Elegí otra fecha.",
    };
  }
  const fechaEntregaProgramada = localDateTimeToInstant(
    fechaProgramada,
    franjaHoraria,
  );
  const fechaFinFranja = localDateTimeToInstant(fechaProgramada, slot.end);
  const { inicioDelDia, inicioDelDiaSiguiente } =
    getArgentinaDayRange(fechaProgramada);

  if (!fechaEntregaProgramada || !fechaFinFranja) {
    return {
      success: false,
      status: 400,
      code: "AGENDA_INVALIDA",
      error: "La fecha y la franja seleccionadas no son válidas.",
    };
  }

  if (fechaFinFranja.getTime() <= now.getTime()) {
    return {
      success: false,
      status: 409,
      code: "FRANJA_VENCIDA",
      error: "La franja seleccionada ya no está disponible. Elegí otra.",
    };
  }

  if (
    (tipoEntrega === "ENVIO" || tienePersonalizados) &&
    fechaEntregaProgramada.getTime() - now.getTime() <=
      REQUIRED_SHIPPING_LEAD_TIME_MS
  ) {
    return {
      success: false,
      status: 409,
      code: "ANTICIPACION_INSUFICIENTE",
      error:
        "Los envíos y los pedidos personalizados requieren más de 24 horas de anticipación. Elegí una franja posterior.",
    };
  }

  return {
    success: true,
    fechaEntregaProgramada,
    inicioDelDia,
    inicioDelDiaSiguiente,
  };
}

export function formatScheduledDelivery(value: string | Date | null): string {
  if (value === null) {
    return "Sin fecha programada";
  }

  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Fecha programada no válida";
  }

  const dateLabel = new Intl.DateTimeFormat("es-AR", {
    dateStyle: "full",
    timeZone: CHECKOUT_TIME_ZONE,
  }).format(date);
  const timeLabel = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: CHECKOUT_TIME_ZONE,
  }).format(date);
  const slot = getDeliverySlots(getArgentinaCalendarDate(date)).find(
    (candidate) => candidate.start === timeLabel,
  );

  return `${dateLabel}, ${slot?.label ?? timeLabel}`;
}
