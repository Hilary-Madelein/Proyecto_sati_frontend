/*
 * Reporte descargable de una estación de Galápagos: una imagen con la lluvia de ayer
 * y hoy frente a los dos límites de la estación. Arriba, la lluvia de cada hora en
 * barras translúcidas (una dentro de otra); abajo, el acumulado del evento de lluvia
 * (vuelve a cero tras 3 horas sin llover), como en el popup.
 * Se dibuja como SVG (sin dependencias) y se pasa a PNG en el navegador.
 */

export interface ReportLimit {
  /** "Límite superior: 30-31 oct, desborde". */
  label: string;
  totalMm: number;
  /** Lluvia acumulada en cada una de las 48 horas de sus dos días. */
  accumulatedMm: number[];
}

/** El mar ahora, medido por el mareógrafo de Santa Cruz. */
export interface SeaReading {
  time: string;
  /** Altura (m) respecto de su nivel medio de los últimos días. */
  levelM: number;
  high: boolean;
  place: string;
}

/** La casilla de la matriz lluvia × mar. */
/** «notice» (aviso): el nivel de Santa Cruz por zonas, en sus estaciones. */
export type GalapagosScenario = "normal" | "precaution" | "notice" | "alert" | "emergency";
export const SCENARIO_LABELS: Record<GalapagosScenario, string> = { normal: "Normal", precaution: "Precaución", notice: "Aviso", alert: "Alerta", emergency: "Emergencia" };

/** "+0,47 m" o "−0,31 m". */
export const formatSeaLevel = (levelM: number) => `${levelM > 0 ? "+" : levelM < 0 ? "−" : ""}${Math.abs(levelM).toLocaleString("es-EC", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`;

/** El evento de lluvia que se acumula: termina tras 3 horas sin lluvia. */
export interface RainEvent {
  /** Cuándo empezó a llover (ISO 8601). */
  start: string;
  totalMm: number;
  /** Lo que cayó antes de las 00:00 de ayer: con eso arranca la gráfica. */
  carriedMm: number;
  /** Ya pasaron 3 horas sin lluvia. */
  ended: boolean;
  /** Fin de la última hora con lluvia (ISO 8601). */
  lastRain?: string;
}

/** Las 24 horas siguientes según tres modelos globales (Open-Meteo): mediana y rango. Solo tendencia. */
export interface RainForecast {
  /** Cada hora por la hora en que termina (ISO 8601): mediana de los modelos y el mayor y menor (mm). */
  hours: { time: string; mm: number; lowMm: number; highMm: number }[];
  totalMm: number;
  lowMm: number;
  highMm: number;
  source?: string;
  /** Lluvia de ECMWF AIFS sola en las 24 horas (mm), para el nivel del pronóstico (ver forecastLevel). */
  aifsMm?: number | null;
  /**
   * El pronóstico ajustado con lo que midió la estación cuando los modelos daban algo parecido
   * (manda el pronóstico; el registro pesa poco): total, rango y cada hora. null sin registro suficiente.
   */
  expected?: { mm: number; lowMm: number; highMm: number; cases: number; modelWeight?: number; hours: { time: string; mm: number }[] } | null;
}

/** Las horas que se dibujan: lo esperado (corregido) si lo hay; si no, la mediana de los modelos. */
export function forecastHours(forecast: RainForecast): { time: string; mm: number; lowMm: number; highMm: number }[] {
  return forecast.expected ? forecast.expected.hours.map((hour) => ({ ...hour, lowMm: hour.mm, highMm: hour.mm })) : forecast.hours;
}

/**
 * El acumulado pronosticado a continuación de lo medido: arranca en el último dato (`hour`, `mm`)
 * y suma la mediana de cada hora pronosticada, hasta `lastHour` (72: las 24:00 de mañana; el acumulado
 * se alarga un día cuando hay pronóstico, para que se vea entero aunque se consulte a las 23:50).
 * `firstTime` es la hora 1 de la gráfica (ISO 8601).
 */
export function forecastCurve(forecast: RainForecast | null | undefined, firstTime: string | undefined, from: { hour: number; mm: number }, lastHour = 72): { hour: number; mm: number }[] {
  if (!forecast || !firstTime || forecast.hours.length === 0) return [];
  const hours = forecastHours(forecast);
  const first = Date.parse(firstTime);
  const points = [from];
  let total = from.mm;
  for (const hour of hours) {
    const at = Math.round((Date.parse(hour.time) - first) / 3_600_000) + 1;
    if (at <= from.hour) continue;
    if (at > lastHour) break;
    total += hour.mm;
    points.push({ hour: at, mm: Math.round(total * 10) / 10 });
  }
  return points.length > 1 ? points : [];
}

/** "17:00 del 15 nov": una hora del registro (hora del continente). */
export function recordHourLabel(time: string): string {
  const date = new Date(Date.parse(time) - 5 * 60 * 60 * 1000);
  const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${String(date.getUTCHours()).padStart(2, "0")}:00 del ${date.getUTCDate()} ${months[date.getUTCMonth()]}`;
}

/** Qué se acumula, en pocas palabras: "18,8 mm en este evento". */
export function eventSummary(totalMm: string, event: RainEvent | null | undefined): string {
  if (event === undefined) return `${totalMm} mm desde ayer`;
  if (event === null) return "sin lluvia desde ayer";
  return event.ended ? `${totalMm} mm, evento terminado` : `${totalMm} mm en este evento`;
}

/** La lluvia promedio de la cuenca de La Cascada (0,62 parte alta + 0,38 parte baja), con que se ajustaron las curvas. */
export interface BasinRain {
  points: { hour: number; accumulatedMm: number; mm: number; time: string }[];
  event: RainEvent | null;
  /** El suelo antes de la tormenta en curso (o ahora). */
  soil: SoilMoisture | null;
}

/** El pronóstico de la cuenca: el de la parte alta y el de la baja con el peso de cada una, en las horas que traen los dos. */
export function basinForecast(high: RainForecast | null | undefined, low: RainForecast | null | undefined, weight = 0.62): RainForecast | null {
  if (!high || !low) return null;
  const below = new Map(forecastHours(low).map((hour) => [Date.parse(hour.time), hour]));
  const mix = (up: number, down: number) => weight * up + (1 - weight) * down;
  const hours = forecastHours(high).flatMap((hour) => {
    const other = below.get(Date.parse(hour.time));
    return other ? [{ time: hour.time, mm: mix(hour.mm, other.mm), lowMm: mix(hour.lowMm, other.lowMm), highMm: mix(hour.highMm, other.highMm) }] : [];
  });
  const total = (key: "mm" | "lowMm" | "highMm") => hours.reduce((sum, hour) => sum + hour[key], 0);
  return hours.length > 0 ? { hours, totalMm: total("mm"), lowMm: total("lowMm"), highMm: total("highMm") } : null;
}

export interface GalapagosReportInput {
  code: string;
  island: string;
  /** Nombre de la estación (para las que no son del INAMHI). */
  name?: string | null;
  /** Red de la estación, si no es la del INAMHI. */
  network?: string;
  /** Estación de la que salen los límites, si no son los suyos. */
  limitsCode?: string;
  level: "normal" | "notice" | "alarm" | "extreme";
  /** Por qué está en ese nivel; null en normal. */
  reason: string | null;
  /** "Aquí estamos": desde las 00:00 de ayer, la lluvia de cada hora y lo acumulado del evento; `hour` va de 1 a 48. */
  now: { hour: number; accumulatedMm: number; mm?: number; time?: string }[];
  /** El evento que se acumula; null si no ha llovido desde ayer. */
  event?: RainEvent | null;
  /** El suelo antes de la tormenta. */
  soil?: SoilMoisture | null;
  /** En Santa Cruz, la lluvia de la cuenca y su pronóstico: con ella va el umbral de La Cascada, no con la de la estación. */
  basin?: (BasinRain & { forecast: RainForecast | null }) | null;
  upper: ReportLimit;
  lower: ReportLimit;
  sea?: SeaReading | null;
  scenario?: GalapagosScenario;
  /** Cuándo se descargó: se dice junto a la hora del último dato de la estación. */
  downloadedAt?: Date;
  /** Las 24 horas siguientes según los modelos; sin él, el reporte no lleva ese panel. */
  forecast?: RainForecast | null;
  /** Zona de Santa Cruz: con ella, el reporte es el de la lluvia en 3 horas (sin límites). */
  zone?: "low" | "high";
  mm3h?: number;
  /** Lluvia de las 24 horas antes de las últimas 3 (mm). */
  prev24hMm?: number;
  /** Momentos que se marcan con una línea vertical en la lluvia de cada hora (para revisar un evento pasado). */
  marks?: { time: string; label: string; color: string }[];
}

const W = 1400;
const H = 1160;
const SCALE = 2;
/** Alto que suma el panel del pronóstico de 24 horas. */
const FORECAST_PANEL = 280;
const C = { upper: "#e34948", lower: "#2a78d6", now: "#111111", ink: "#0b0b0b", ink2: "#52514e", ink3: "#8a8983", grid: "#e6e5e1", surface: "#fcfcfb" };
const FONT = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
/** El registro del INAMHI cuenta los días en hora del continente (UTC-5). */
const RECORD_OFFSET_MS = 5 * 60 * 60 * 1000;
/**
 * Momentos del episodio del límite superior que se marcan con una línea vertical:
 * `hour` es la hora (1 a 48) desde las 00:00 de su primer día. En Santa Cruz, la
 * inundación de La Cascada del 31 de octubre de 2026: empezó a la 01:00 y su nivel
 * máximo se reportó a las 04:00.
 */
const UPPER_EVENTS: Readonly<Record<string, readonly { hour: number; label: string; time: string; highlight?: boolean }[]>> = {
  M0191: [
    { hour: 25, label: "Inicio de la inundación en La Cascada", time: "01:00 del 31 oct", highlight: true },
    { hour: 28, label: "Nivel máximo de inundación reportado", time: "04:00 del 31 oct" },
  ],
};
const LEVEL_TEXT ={ normal: "sin alarma", notice: "en aviso", alarm: "en alarma", extreme: "en alarma extrema" } as const;

const fmt = (value: number, decimals = 1) => value.toLocaleString("es-EC", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const pad = (value: number) => String(value).padStart(2, "0");

/** De la curva acumulada, la lluvia de cada hora. */
function hourly(accumulated: readonly number[]): number[] {
  return accumulated.map((mm, index) => Math.max(0, Math.round((mm - (accumulated[index - 1] ?? 0)) * 10) / 10));
}

/** Tope del eje y el paso de sus marcas: números redondos, con aire arriba. */
function axis(max: number): { top: number; step: number } {
  const step = [2, 5, 10, 20, 25, 50, 100, 200].find((size) => (max * 1.12) / size <= 5) ?? 500;
  return { top: Math.max(step, Math.ceil((max * 1.12) / step) * step), step };
}

function wrap(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (line && line.length + word.length + 1 > maxChars) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

interface TextOptions {
  size?: number;
  fill?: string;
  weight?: number;
  anchor?: "start" | "middle" | "end";
  /** Borde del color del fondo, para leerse encima de las barras. */
  halo?: boolean;
}

function text(x: number, y: number, content: string, { size = 15, fill = C.ink2, weight = 400, anchor = "start", halo = false }: TextOptions = {}): string {
  const outline = halo ? ` stroke="${C.surface}" stroke-width="5" stroke-linejoin="round" paint-order="stroke"` : "";
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${size}" fill="${fill}" font-weight="${weight}" text-anchor="${anchor}"${outline}>${esc(content)}</text>`;
}

/** El día (del registro) de la última hora con dato y su hora, "09:00". */
function lastDatum(now: GalapagosReportInput["now"]): { date: Date; hourLabel: string } {
  const last = now.at(-1);
  const time = last?.time ? Date.parse(last.time) : Date.now();
  const date = new Date(time - RECORD_OFFSET_MS);
  return { date, hourLabel: last ? `${pad(last.hour % 24)}:00` : "–" };
}

/** Partes de "Límite superior: 30-31 oct, desborde": el nombre y el detalle. */
function limitParts(limit: ReportLimit): { name: string; detail: string } {
  const [name, ...rest] = limit.label.split(":");
  return { name: name.trim(), detail: rest.join(":").trim() };
}

/** El reporte como SVG (1400 × 1160). */
export function galapagosReportSvg(input: GalapagosReportInput): string {
  const { island, code, upper, lower, now, event } = input;
  const carried = event?.carriedMm ?? 0;
  const current = now.at(-1);
  const hoursNow = current?.hour ?? 0;
  const total = current?.accumulatedMm ?? 0;
  const nowCurve = now.map((point) => point.accumulatedMm);
  // La lluvia de cada hora llega aparte: el acumulado es solo del evento.
  const nowHourly = now.every((point) => point.mm !== undefined) ? now.map((point) => point.mm ?? 0) : hourly(nowCurve);
  const series = { upper: hourly(upper.accumulatedMm), lower: hourly(lower.accumulatedMm), now: nowHourly };
  const { date, hourLabel } = lastDatum(now);
  const dayName = `${date.getUTCDate()} de ${MONTHS[date.getUTCMonth()]}`;
  // La lluvia de hoy: la de las horas que siguen a las 24 de ayer.
  const today = hoursNow > 24 ? Math.round(nowHourly.slice(24).reduce((sum, mm) => sum + mm, 0) * 10) / 10 : null;
  const since = event ? ` desde las ${recordHourLabel(event.start)}` : "";
  const upperSameHour = upper.accumulatedMm[hoursNow - 1] ?? 0;
  const lowerSameHour = lower.accumulatedMm[hoursNow - 1] ?? 0;

  const left = 92;
  const right = 1212;
  const x = (hour: number) => left + (hour / 48) * (right - left);
  const slot = (right - left) / 48;
  const parts: string[] = [];
  const push = (...items: string[]) => parts.push(...items);

  // ── Cabecera ──
  // Tras la fecha, la hora en que se generó (GMT-5, la del registro).
  const downloaded = input.downloadedAt ? new Date(input.downloadedAt.getTime() - RECORD_OFFSET_MS) : null;
  const updated = downloaded ? `, ${pad(downloaded.getUTCHours())}:${pad(downloaded.getUTCMinutes())} (GMT-5)` : "";
  // Una estación de otra red se dice por su nombre; sus límites son los de la estación del INAMHI.
  const other = input.network ? { name: input.name ?? code, limits: input.limitsCode ?? code } : null;
  push(text(left, 66, `${island}${other ? ` · ${other.name}` : ""} hoy, ${dayName}${updated}, frente a sus límites`, { size: other ? 28 : 31, fill: C.ink, weight: 700 }));
  const eventText =
    event === undefined
      ? `Desde ayer, ${fmt(total)} mm.`
      : event === null
        ? "Sin evento de lluvia desde ayer."
        : `${event.ended ? "Último evento, ya terminado" : "Evento en curso"}: ${fmt(total)} mm${since}${carried > 0 ? ` (${fmt(carried)} mm antes de las 00:00 de ayer)` : ""}.`;
  const headline = `${today === null ? `Hasta las ${hourLabel}.` : `Hoy: ${fmt(today)} mm hasta las ${hourLabel}.`} ${eventText} Límites de dos días: ${fmt(lower.totalMm, 0)} y ${fmt(upper.totalMm, 0)} mm.`;
  push(text(left, 104, headline, { size: 17.5 }));
  // La estación publica cada hora con retraso: se dice cuándo se descargó y hasta qué hora hay dato.
  const asOf = downloaded ? `Último dato publicado: ${hourLabel} · ` : "";
  const stationText = other ? `Estación ${other.name}, ${input.network} · límites de la estación ${other.limits}, INAMHI` : `Estación ${code}, INAMHI`;
  push(text(left, 132, `${asOf}${stationText} · cada episodio se muestra con sus dos días completos, con las horas del registro`, { size: 14.5, fill: C.ink3 }));

  // ── Leyenda ──
  const legend: Array<[string, number, string]> = [
    [C.now, 0.88, `Ayer y hoy, ${dayName} (hasta las ${hourLabel})`],
    [C.upper, 0.38, upper.label],
    [C.lower, 0.45, lower.label],
  ];
  let legendX = left + 6;
  for (const [color, opacity, label] of legend) {
    push(`<rect x="${legendX}" y="161" width="24" height="15" fill="${color}" fill-opacity="${opacity}"/>`, text(legendX + 36, 174, label, { size: 15.5, fill: C.ink }));
    legendX += 36 + label.length * 8.3 + 34;
  }

  // ── Arriba: la lluvia de cada hora, tres barras por hora, una dentro de otra ──
  const top1 = 232;
  const base1 = 512;
  const scale1 = axis(Math.max(1, ...series.upper, ...series.lower, ...series.now));
  const y1 = (mm: number) => base1 - (mm / scale1.top) * (base1 - top1);
  push(text(left, 208, "Lluvia de cada hora, ayer y hoy", { size: 18, fill: C.ink, weight: 700 }));
  for (let mm = 0; mm <= scale1.top; mm += scale1.step) {
    push(`<line x1="${left}" x2="${right}" y1="${y1(mm)}" y2="${y1(mm)}" stroke="${C.grid}"/>`, text(left - 10, y1(mm) + 5, String(mm), { size: 14, anchor: "end" }));
  }
  const bars = (values: readonly number[], width: number, color: string, opacity: number) =>
    values
      .map((mm, index) => (mm > 0 ? `<rect x="${(x(index + 0.5) - (slot * width) / 2).toFixed(1)}" y="${y1(mm).toFixed(1)}" width="${(slot * width).toFixed(1)}" height="${(base1 - y1(mm)).toFixed(1)}" fill="${color}" fill-opacity="${opacity}"/>` : ""))
      .join("");
  push(bars(series.upper, 0.92, C.upper, 0.38), bars(series.lower, 0.62, C.lower, 0.45), bars(series.now, 0.32, C.now, 0.88));
  push(`<line x1="${x(24)}" x2="${x(24)}" y1="${top1}" y2="${base1}" stroke="${C.ink3}" stroke-width="1"/>`);
  const events = UPPER_EVENTS[input.limitsCode ?? code] ?? [];
  const eventLine = (hour: number, top: number, base: number, xf = x) => `<line x1="${xf(hour)}" x2="${xf(hour)}" y1="${top}" y2="${base}" stroke="${C.upper}" stroke-width="2" stroke-dasharray="7 5"/>`;
  if (hoursNow > 0 && hoursNow < 48) {
    push(`<line x1="${x(hoursNow)}" x2="${x(hoursNow)}" y1="${top1}" y2="${base1}" stroke="${C.now}" stroke-width="1.4" stroke-dasharray="3 5"/>`);
    // Encima de la gráfica, para no tapar las barras.
    push(text(Math.max(left + 400, x(hoursNow)), top1 - 9, `último dato: ${hourLabel}`, { size: 13.5, anchor: "middle" }));
  }
  // La hora más lluviosa del límite superior y la de ahora, con su valor encima.
  const peak = (values: readonly number[]) => values.reduce((best, mm, index) => (mm > values[best] ? index : best), 0);
  const upperPeak = peak(series.upper);
  push(text(Math.min(right - 120, Math.max(left + 120, x(upperPeak + 0.5))), y1(series.upper[upperPeak]) - 9, `${limitParts(upper).name}: ${fmt(series.upper[upperPeak])} mm en una hora`, { size: 14, fill: C.ink, anchor: "middle", halo: true }));
  if (series.now.length > 0) {
    const nowPeak = peak(series.now);
    if (series.now[nowPeak] >= 1) {
      push(text(x(nowPeak + 0.5), y1(series.now[nowPeak]) - 9, `${fmt(series.now[nowPeak])} mm`, { size: 14, fill: C.ink, weight: 700, anchor: "middle", halo: true }));
    }
  }
  // Abajo de cada gráfica: una marca por hora y la etiqueta cada 3 horas.
  const ticks = (base: number, xf = x, span = 48) =>
    Array.from({ length: span + 1 }, (_, hour) => {
      const labelled = hour % (span > 48 ? 6 : 3) === 0;
      const mark = `<line x1="${xf(hour)}" x2="${xf(hour)}" y1="${base}" y2="${base + (labelled ? 8 : 4)}" stroke="${C.ink3}" stroke-width="1"/>`;
      return labelled ? mark + text(xf(hour), base + 26, hour === span ? "24:00" : `${pad(hour % 24)}:00`, { size: 13.5, anchor: "middle" }) : mark;
    }).join("");
  push(ticks(base1), text(x(12), base1 + 54, "primer día", { size: 15, fill: C.ink3, anchor: "middle" }), text(x(36), base1 + 54, "segundo día", { size: 15, fill: C.ink3, anchor: "middle" }));
  push(`<text transform="translate(${left - 50} ${(top1 + base1) / 2}) rotate(-90)" font-size="15" fill="${C.ink2}" text-anchor="middle">mm en cada hora</text>`);

  // ── Abajo: el acumulado de ayer y hoy, como en el popup; con pronóstico, se alarga hasta mañana ──
  const ahead = forecastCurve(input.forecast, now[0]?.time, { hour: hoursNow, mm: total });
  const span2 = ahead.length > 1 ? 72 : 48;
  const xb = (hour: number) => left + (hour / span2) * (right - left);
  const top2 = 628;
  const base2 = 946;

  const scale2 = axis(Math.max(upper.totalMm, total, carried, ahead.at(-1)?.mm ?? 0));
  const y2 = (mm: number) => base2 - (mm / scale2.top) * (base2 - top2);
  /** `from`: con cuánto arranca a las 00:00 del primer día. */
  const curve = (values: readonly number[], from = 0) => [`${xb(0)},${y2(from).toFixed(1)}`, ...values.map((mm, index) => `${xb(index + 1).toFixed(1)},${y2(mm).toFixed(1)}`)].join(" ");
  push(text(left, 604, event === undefined ? "Acumulado de ayer y hoy" : "Acumulado del evento de lluvia", { size: 18, fill: C.ink, weight: 700 }));
  for (let mm = 0; mm <= scale2.top; mm += scale2.step) {
    push(`<line x1="${left}" x2="${right}" y1="${y2(mm)}" y2="${y2(mm)}" stroke="${C.grid}"/>`, text(left - 10, y2(mm) + 5, String(mm), { size: 14, anchor: "end" }));
  }
  const band = `${curve(upper.accumulatedMm)} ${lower.accumulatedMm.map((mm, index) => `${xb(index + 1).toFixed(1)},${y2(mm).toFixed(1)}`).reverse().join(" ")} ${xb(0)},${y2(0)}`;
  push(`<polygon points="${band}" fill="${C.upper}" fill-opacity="0.10"/>`);
  push(`<line x1="${xb(24)}" x2="${xb(24)}" y1="${top2}" y2="${base2}" stroke="${C.ink3}" stroke-width="1"/>`);
  // Los rótulos de los límites se dibujan al final, encima del pronóstico, para que nada los tape.
  const limitLabels: string[] = [];
  for (const [limit, color] of [[upper, C.upper], [lower, C.lower]] as const) {
    const { name, detail } = limitParts(limit);
    const endY = y2(limit.totalMm);
    push(`<polyline points="${curve(limit.accumulatedMm)}" fill="none" stroke="${color}" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"/>`);
    push(`<circle cx="${xb(48)}" cy="${endY}" r="5.5" fill="${color}" stroke="${C.surface}" stroke-width="2"/>`);
    // El rótulo del límite, a la derecha de donde termina su curva.
    const labelY = limit === lower ? Math.min(endY, base2 - 28) : Math.max(endY, top2 + 18);
    limitLabels.push(text((span2 > 48 ? xb(48) : right) + 16, labelY - 13, name, { size: 14.5, fill: C.ink, halo: true }), text((span2 > 48 ? xb(48) : right) + 16, labelY + 6, detail, { size: 14.5, fill: C.ink, halo: true }), text((span2 > 48 ? xb(48) : right) + 16, labelY + 25, `${fmt(limit.totalMm, 0)} mm`, { size: 14.5, fill: C.ink, halo: true }));
  }
  // Los momentos del episodio del límite superior: la línea, el punto sobre su curva y qué pasó, arriba.
  events.forEach((event, index) => {
    const mm = upper.accumulatedMm[event.hour - 1] ?? 0;
    const side = index % 2 === 0 ? -1 : 1;
    const anchor = side < 0 ? "end" : "start";
    push(eventLine(event.hour, top2, base2, xb));
    if (event.highlight) {
      // Lo acumulado en ese momento, resaltado: una guía hasta el eje, un punto grande con aro y la cifra al lado.
      push(`<line x1="${left}" x2="${xb(event.hour)}" y1="${y2(mm)}" y2="${y2(mm)}" stroke="${C.upper}" stroke-width="1.6" stroke-dasharray="3 5"/>`);
      push(`<circle cx="${xb(event.hour)}" cy="${y2(mm)}" r="15" fill="${C.upper}" fill-opacity="0.18"/>`, `<circle cx="${xb(event.hour)}" cy="${y2(mm)}" r="8.5" fill="${C.upper}" stroke="${C.surface}" stroke-width="2.5"/>`);
      push(text(xb(event.hour) - 22, y2(mm) - 12, `${fmt(mm, 0)} mm`, { size: 24, fill: C.ink, weight: 700, anchor: "end", halo: true }));
      push(text(xb(event.hour) - 22, y2(mm) + 24, "acumulados al empezar", { size: 14.5, fill: C.ink, anchor: "end", halo: true }));
    } else push(`<circle cx="${xb(event.hour)}" cy="${y2(mm)}" r="5.5" fill="${C.upper}" stroke="${C.surface}" stroke-width="2"/>`);
    push(text(xb(event.hour) + side * 9, top2 + 19, event.label, { size: 14.5, fill: C.ink, anchor, halo: true }));
    push(text(xb(event.hour) + side * 9, top2 + 38, `${event.time} · con ${fmt(mm, 0)} mm acumulados`, { size: 14.5, fill: C.ink, anchor, halo: true }));
  });
  if (current) {
    const nowX = xb(hoursNow);
    const nowY = y2(total);
    push(`<polyline points="${curve(nowCurve, carried)}" fill="none" stroke="${C.now}" stroke-width="4" stroke-dasharray="14 8" stroke-linejoin="round"/>`);
    // Dónde empezó el evento: dentro de la gráfica, una marca; si venía de antes, con cuánto arranca.
    const firstTime = now[0]?.time ? Date.parse(now[0].time) : null;
    const startHour = event && firstTime !== null ? Math.round((Date.parse(event.start) - firstTime) / 3_600_000) + 1 : null;
    if (event && carried > 0) {
      push(`<circle cx="${xb(0)}" cy="${y2(carried)}" r="5.5" fill="${C.now}" stroke="${C.surface}" stroke-width="2"/>`);
      push(text(xb(0) + 12, y2(carried) - 12, `Viene de antes: ${fmt(carried)} mm${since}`, { size: 14.5, fill: C.ink, weight: 700, halo: true }));
    } else if (startHour !== null && startHour > 0 && startHour < hoursNow) {
      push(`<line x1="${xb(startHour)}" x2="${xb(startHour)}" y1="${base2 - 26}" y2="${base2}" stroke="${C.now}" stroke-width="1.6"/>`);
      push(text(xb(startHour) - 7, base2 - 12, "empieza el evento", { size: 13.5, fill: C.ink, anchor: "end", halo: true }));
    }
    // Lo pronosticado, a continuación de lo medido: gris y punteado, hasta las 24:00 de hoy.
    if (ahead.length > 1) {
      const end = ahead.at(-1)!;
      push(`<polyline points="${ahead.map((point) => `${xb(point.hour).toFixed(1)},${y2(point.mm).toFixed(1)}`).join(" ")}" fill="none" stroke="${C.ink3}" stroke-width="3.5" stroke-dasharray="3 6" stroke-linecap="round"/>`);
      push(`<circle cx="${xb(end.hour)}" cy="${y2(end.mm)}" r="5" fill="${C.surface}" stroke="${C.ink3}" stroke-width="2.5"/>`);
      // Lo medido más lo pronosticado: aproximado.
      push(text(xb(end.hour) + 10, y2(end.mm) + 5, `~${fmt(end.mm, 0)} mm`, { size: 14.5, fill: C.ink2, weight: 700, halo: true }));
    }
    push(`<circle cx="${nowX}" cy="${nowY}" r="7.5" fill="${C.now}" stroke="${C.surface}" stroke-width="2.5"/>`);
    // "Aquí estamos": arriba y a la derecha del punto mientras quepa; si no, a la izquierda.
    const fitsBelow = nowY + 62 + 22 < base2 - 12;
    const below = (ahead.length > 1 || nowY - 78 < top2 + 60) && fitsBelow;
    const side = hoursNow > span2 - 10 || (ahead.length > 1 && !below) ? -1 : 1;
    const labelX = nowX + side * 150;
    // Si el punto queda muy arriba (un evento largo), el rótulo va debajo: arriba están los momentos del límite superior.
    // Con pronóstico, debajo: arriba a la derecha va la línea de lo esperado.
    const labelY = below ? nowY + 62 : nowY - 78;
    push(`<line x1="${nowX + side * 9}" y1="${nowY + (below ? 7 : -7)}" x2="${labelX - side * 62}" y2="${labelY + (below ? -18 : 30)}" stroke="${C.now}" stroke-width="1.3"/>`);
    push(text(labelX, labelY, "Aquí estamos", { size: 17, fill: C.ink, weight: 700, anchor: "middle", halo: true }), text(labelX, labelY + 22, eventSummary(fmt(total), event), { size: 17, fill: C.ink, weight: 700, anchor: "middle", halo: true }));
  }
  push(...limitLabels);
  push(ticks(base2, xb, span2), ...(span2 > 48 ? [text(xb(60), base2 + 62, "mañana (pronóstico)", { size: 15, fill: C.ink3, anchor: "middle" })] : []), text(xb(12), base2 + 62, "ayer", { size: 15, fill: C.ink3, anchor: "middle" }), text(xb(36), base2 + 62, "hoy", { size: 15, fill: C.ink3, anchor: "middle" }));
  push(`<text transform="translate(${left - 58} ${(top2 + base2) / 2}) rotate(-90)" font-size="15" fill="${C.ink2}" text-anchor="middle">mm acumulados</text>`);

  // ── Lectura y fuente ──
  const position = total >= upperSameHour ? "va por encima del límite superior" : total >= lowerSameHour ? "va entre sus dos límites" : "va por debajo del límite inferior";
  const reason = input.reason ? ` (${input.reason})` : "";
  const reading = `Qué dice: la lluvia ${position}. ${event ? `El evento${since}` : "Desde ayer"} acumula ${fmt(total)} mm, frente a ${fmt(lowerSameHour)} mm del límite inferior y ${fmt(upperSameHour)} mm del límite superior a esa misma hora. En el sistema la estación está ${LEVEL_TEXT[input.level] ?? LEVEL_TEXT.normal}${reason}.`;
  const sea = input.sea
    ? ` El mar está ${input.sea.high ? "alto" : "bajo"} (${formatSeaLevel(input.sea.levelM)} respecto de su nivel medio, mareógrafo de ${input.sea.place})${input.scenario ? `; lluvia y mar juntos: ${SCENARIO_LABELS[input.scenario].toLowerCase()}` : ""}.`
    : "";
  wrap(reading + sea, 148).forEach((line, index) => push(text(left, 1050 + index * 25, line, { size: 16 })));
  const sourceText = other ? `Fuente: ${input.network}, lluvia horaria de la estación; límites de la estación ${other.limits} del INAMHI. Sistema SATI` : "Fuente: INAMHI, lluvia horaria de la estación tomada del sistema SATI";
  push(text(left, 1128, `${sourceText} (dato en vivo). Horas del registro (hora del continente; en Galápagos es una hora menos).`, { size: 12.5, fill: C.ink3 }));
  push(text(left, 1146, "Cada barra es la lluvia de la hora que termina en esa marca. Los límites empiezan a las 00:00 de su primer día; el acumulado de ahora, donde empezó el evento.", { size: 12.5, fill: C.ink3 }));

  // ── Próximas 24 horas: pronóstico de los modelos globales, solo como tendencia ──
  const forecast = input.forecast && input.forecast.hours.length > 0 ? input.forecast : null;
  const height = forecast ? H + FORECAST_PANEL : H;
  if (forecast) {
    const top3 = H + 70;
    const base3 = H + 200;
    const hours = forecastHours(forecast);
    const xf = (index: number) => left + (index / hours.length) * (right - left);
    const slotF = (right - left) / hours.length;
    const scale3 = axis(Math.max(1, ...hours.map((hour) => hour.highMm)));
    const y3 = (mm: number) => base3 - (mm / scale3.top) * (base3 - top3);
    push(`<line x1="${left}" x2="${right}" y1="${H + 6}" y2="${H + 6}" stroke="${C.grid}" stroke-width="2"/>`);
    push(text(left, H + 42, "Próximas 24 horas · pronóstico", { size: 18, fill: C.ink, weight: 700 }));
    const summary = forecast.expected
      ? `Esperado: ${fmt(forecast.expected.mm, 0)} mm (de ${fmt(forecast.expected.lowMm, 0)} a ${fmt(forecast.expected.highMm, 0)}) · modelos ${fmt(forecast.totalMm)} mm, ajustados ${Math.round((1 - (forecast.expected.modelWeight ?? 0.8)) * 100)} % con lo medido en ${forecast.expected.cases} casos parecidos`
      : `${fmt(forecast.totalMm)} mm (de ${fmt(forecast.lowMm)} a ${fmt(forecast.highMm)} según el modelo) · modelos globales sin corregir: solo tendencia`;
    push(text(left + 290, H + 42, summary, { size: 15.5 }));
    for (let mm = 0; mm <= scale3.top; mm += scale3.step) {
      push(`<line x1="${left}" x2="${right}" y1="${y3(mm)}" y2="${y3(mm)}" stroke="${C.grid}"/>`, text(left - 10, y3(mm) + 5, String(mm), { size: 14, anchor: "end" }));
    }
    hours.forEach((hour, index) => {
      const center = xf(index + 0.5);
      if (hour.highMm > hour.mm) push(`<line x1="${center}" x2="${center}" y1="${y3(hour.highMm)}" y2="${y3(hour.mm)}" stroke="${C.ink3}" stroke-width="1.5" stroke-dasharray="3 3"/>`);
      if (hour.mm > 0) push(`<rect x="${(center - slotF * 0.3).toFixed(1)}" y="${y3(hour.mm).toFixed(1)}" width="${(slotF * 0.6).toFixed(1)}" height="${(base3 - y3(hour.mm)).toFixed(1)}" fill="${C.ink3}" fill-opacity="0.6"/>`);
      const end = new Date(Date.parse(hour.time) - RECORD_OFFSET_MS);
      if (end.getUTCHours() % 3 === 0) push(text(xf(index + 1), base3 + 24, `${pad(end.getUTCHours())}:00`, { size: 13.5, anchor: "middle" }));
    });
    push(`<line x1="${left}" x2="${right}" y1="${base3}" y2="${base3}" stroke="${C.ink3}"/>`);
    push(`<text transform="translate(${left - 50} ${(top3 + base3) / 2}) rotate(-90)" font-size="15" fill="${C.ink2}" text-anchor="middle">mm por hora</text>`);
    const note = forecast.expected
      ? "Barras: pronóstico de Open-Meteo (ECMWF AIFS, NOAA AIGFS y Météo-France) ajustado con lo que midió la estación cuando los modelos daban algo parecido. Solos, en Galápagos se quedan cortos."
      : `Barras: mediana de los modelos ${forecast.source ? `de ${forecast.source}` : "ECMWF AIFS, NOAA AIGFS y Météo-France"}; línea punteada: hasta dónde llega el más lluvioso. Malla de ~25 km: no ve bien la lluvia sobre el relieve de la isla.`;
    push(text(left, base3 + 52, note, { size: 12.5, fill: C.ink3 }));
  }

  // El umbral de inundación, debajo de todo.
  const points = now.filter((point): point is { hour: number; accumulatedMm: number; mm: number; time: string } => point.mm != null && Boolean(point.time));
  push(criticalPanel(points, event, input.marks, height + 30, left, right, input.island, forecast, input.soil));
  const full = height + CRITICAL_PANEL;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${full}" viewBox="0 0 ${W} ${full}" font-family="${FONT}"><rect width="${W}" height="${full}" fill="${C.surface}"/>${parts.join("")}</svg>`;
}

/**
 * Las tres curvas de La Cascada (Puerto Ayora), con suelo normal: la lluvia (mm) acumulada desde que empezó la tormenta,
 * P = a · D^b, con que el agua llega a 0,3 m (se desborda), 1 m y 1,5 m. Solo son
 * para este panel: no cambian la alerta de Santa Cruz.
 *
 * La forma (b) es la del modelo calibrado (HEC-HMS + HEC-RAS, bloques alternos, 19/12/2026). La altura
 * (a) se ajustó el 23/12/2026 a lo observado el 30/10 en Galápagos: desborde a las 22:00 y 1,5 m a las
 * 00:00 (1 m, a las 23:00, sale del modelo), con la lluvia promedio de la cuenca
 * (0,62 Miconia + 0,38 parte baja). Antes: 69,6; 81,1 y 87,8.
 */
export const CASCADA_CURVES = [
  { key: "d03", label: "0,3 m de agua", a: 97.4, b: 0.247, color: "#ca8a04" },
  { key: "d10", label: "1 m de agua", a: 118, b: 0.237, color: "#ea580c" },
  { key: "d15", label: "1,5 m de agua", a: 128.6, b: 0.233, color: "#dc2626" },
] as const;

export type CascadaCurve = (typeof CASCADA_CURVES)[number];

/** El suelo antes de la tormenta, por la lluvia de los 5 días previos en la cuenca: seco < 36 mm, húmedo > 53 (lo calcula el servidor). */
export type SoilState = "dry" | "normal" | "wet";
export interface SoilMoisture {
  state: SoilState;
  mm5d: number;
}

/**
 * Cuánto cambian las curvas con el suelo: el cociente entre la curva de desborde del modelo con suelo
 * seco (AMC I) o húmedo (AMC III) y la normal (AMC II), k · D^e. Con suelo húmedo basta el 61 % de la
 * lluvia en 1 h y el 77 % en 24 h; seco, hace falta el 156 % y el 137 %.
 */
const SOIL_FACTOR: Record<SoilState, { k: number; e: number }> = { dry: { k: 1.556, e: -0.0408 }, normal: { k: 1, e: 0 }, wet: { k: 0.611, e: 0.0728 } };
const SOIL_LABEL: Record<SoilState, string> = { dry: "Suelo seco", normal: "Suelo normal", wet: "Suelo húmedo" };

/** "Suelo húmedo: 143 mm en los 5 días previos". */
export const soilText = (soil: SoilMoisture | null | undefined) =>
  soil ? `${SOIL_LABEL[soil.state]}: ${Math.round(soil.mm5d)} mm en los 5 días previos` : "Suelo: sin datos de los 5 días previos; curvas de suelo normal";

/** Lo que pide una curva (mm) a esas horas de la tormenta, según el suelo. */
export const curveMm = (curve: CascadaCurve, duration: number, soil: SoilState = "normal") => {
  const { k, e } = SOIL_FACTOR[soil];
  return curve.a * k * Math.max(0, duration) ** (curve.b + e);
};

/** La primera curva: con cuánta lluvia se desborda La Cascada. */
export const criticalMm = (duration: number, soil: SoilState = "normal") => curveMm(CASCADA_CURVES[0], duration, soil);

/** Alto del reporte de Santa Cruz (sin límites de M0191: la lluvia en 3 horas y el evento). */
const SC_H = 1030;
/** Los cortes de la lluvia en 3 horas que deciden el nivel (como en el backend). */
const SC_LINES: Record<"low" | "high", { mm: number; label: string; color: string }[]> = {
  high: [
    { mm: 25, label: "amarilla", color: "#ca8a04" },
    { mm: 45, label: "naranja", color: "#ea580c" },
    { mm: 90, label: "roja", color: "#dc2626" },
  ],
  low: [{ mm: 70, label: "roja", color: "#dc2626" }],
};
const SC_LEVELS = {
  normal: { label: "Verde", color: "#2e7d32", action: "Normal" },
  notice: { label: "Alerta amarilla", color: "#ca8a04", action: "Prepararse" },
  alarm: { label: "Alerta naranja", color: "#ea580c", action: "Alistarse para salir" },
  extreme: { label: "Alerta roja", color: "#dc2626", action: "Evacuar" },
} as const;
/** Parte alta: suelo mojado desde esta lluvia en las 24 horas previas (mm). */
const SC_WET_MM = 80;

/**
 * Lo máximo que llovió en 3 horas dentro del evento en curso y el nivel que eso dio, para que se vea
 * si hubo alerta antes aunque ahora esté en verde. null sin evento o si el máximo es lo de ahora.
 */
export function eventPeak3h(points: readonly { mm: number; time: string }[], event: RainEvent | null | undefined, zone: "low" | "high", wet: boolean): { mm: number; time: string; level: string | null; color: string } | null {
  if (!event || points.length === 0) return null;
  const begin = Date.parse(event.start);
  let best: { mm: number; time: string } | null = null;
  points.forEach((point, index) => {
    if (Date.parse(point.time) < begin) return;
    const mm = Math.round(points.slice(Math.max(0, index - 2), index + 1).reduce((total, item) => total + item.mm, 0) * 10) / 10;
    if (!best || mm > best.mm) best = { mm, time: point.time };
  });
  const peak = best as { mm: number; time: string } | null;
  if (!peak || peak.mm <= 0 || peak.time === points.at(-1)!.time) return null;
  const cuts = zone === "high" && wet ? [{ mm: 15, label: "naranja", color: "#ea580c" }, { mm: 45, label: "roja", color: "#dc2626" }] : SC_LINES[zone];
  const reached = [...cuts].reverse().find((cut) => peak.mm >= cut.mm);
  return { ...peak, level: reached ? `alerta ${reached.label}` : null, color: reached?.color ?? "#475569" };
}

/** La red de Santa Cruz que da el servidor: los motivos y la estación que manda en cada zona. */
export interface SantaCruzNetwork {
  reasons: string[];
  low: { code: string; name: string } | null;
  high: { code: string; name: string } | null;
}

/** Cómo actúa la red de Santa Cruz, en una frase. */
export const SANTA_CRUZ_NETWORK_RULE = "En Santa Cruz manda la estación donde más llueve, en la parte alta o en Puerto Ayora.";

/**
 * Qué estación activa la alerta y por qué: «EPMAPASC - ESPOL (Puerto Ayora): 43,4 mm en 24 horas».
 * Si es la propia estación, «esta estación». null si no hay motivo.
 */
export function triggerText(network: SantaCruzNetwork | null | undefined, selfCode: string): string | null {
  if (!network || network.reasons.length === 0) return null;
  const zones = [
    { suffix: " en la parte alta", place: "parte alta", station: network.high },
    { suffix: " en Puerto Ayora", place: "Puerto Ayora", station: network.low },
  ];
  return network.reasons
    .map((reason) => {
      const zone = zones.find((item) => reason.endsWith(item.suffix));
      if (!zone || !zone.station) return reason;
      const who = zone.station.code === selfCode ? `esta estación (${zone.place})` : `${zone.station.name} (${zone.place})`;
      return `${who}: ${reason.slice(0, -zone.suffix.length)}`;
    })
    .join("; ");
}

/** La hora del continente de un instante ISO: "14:00". */
function hourOf(time: string): string {
  const date = new Date(Date.parse(time) - RECORD_OFFSET_MS);
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

function dayOf(time: string): string {
  const date = new Date(Date.parse(time) - RECORD_OFFSET_MS);
  return `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}`;
}

/**
 * El reporte de una estación de Santa Cruz, como su popup: el nivel y la lluvia en 3 horas
 * que lo decide, las 24 horas previas, la lluvia de cada hora con la de 3 horas y sus cortes,
 * y el evento de lluvia en curso.
 */
export function santaCruzReportSvg(input: GalapagosReportInput): string {
  const zone = input.zone ?? "low";
  const points = input.now.filter((point): point is { hour: number; accumulatedMm: number; mm: number; time: string } => point.mm != null && Boolean(point.time));
  const sums = points.map((_, index) => points.slice(Math.max(0, index - 2), index + 1).reduce((total, point) => total + point.mm, 0));
  const shown = points.slice(-36);
  const shownSums = sums.slice(-36);
  const level = SC_LEVELS[input.level] ?? SC_LEVELS.normal;
  const mm3h = input.mm3h ?? shownSums.at(-1) ?? 0;
  const prev = input.prev24hMm;
  const wet = zone === "high" && (prev ?? 0) > SC_WET_MM;
  const last = shown.at(-1);
  const parts: string[] = [];
  const push = (part: string) => parts.push(part);
  const left = 70;
  const right = W - 150;

  // Cabecera
  push(`<rect x="0" y="0" width="${W}" height="12" fill="${level.color}"/>`);
  push(text(left, 62, `${input.island.toUpperCase()} · ${(input.name ?? input.code).toUpperCase()}`, { size: 17, fill: C.ink3, weight: 700 }));
  // El nivel es el de toda la isla: con motivo, se dice cuál (puede venir de otra estación).
  push(text(left, 122, input.reason ? `Ahora: ${level.label} en Santa Cruz` : `Ahora: ${level.label} · ${fmt(mm3h)} mm en 3 horas`, { size: 46, fill: level.color, weight: 800 }));
  push(text(W - 70, 122, level.action, { size: 24, fill: level.color, weight: 800, anchor: "end" }));
  const downloaded = input.downloadedAt ? ` · descargado a las ${pad(new Date(input.downloadedAt.getTime() - RECORD_OFFSET_MS).getUTCHours())}:${pad(new Date(input.downloadedAt.getTime() - RECORD_OFFSET_MS).getUTCMinutes())}` : "";
  push(text(left, 152, last ? `Dato de las ${hourOf(last.time)} del ${dayOf(last.time)} (hora del continente)${downloaded}` : "Sin dato", { size: 17, fill: C.ink2 }));

  // Con motivo, un renglón más: quién la activa y cómo actúa la red.
  const extra = input.reason ? 34 : 0;
  if (input.reason) {
    push(text(left, 182, `La activa ${input.reason}.`, { size: 18, fill: level.color, weight: 800 }));
    push(text(left, 208, SANTA_CRUZ_NETWORK_RULE, { size: 16, fill: C.ink2 }));
  }
  const peak = eventPeak3h(points, input.event, zone, wet);
  if (peak) push(text(left, input.reason ? 238 : 182, `Máximo ${input.event?.ended ? "del último evento" : "de este evento"}: ${fmt(peak.mm)} mm en 3 h a las ${hourOf(peak.time)} del ${dayOf(peak.time)}${peak.level ? ` (${peak.level})` : ""}`, { size: 18, fill: peak.color, weight: 800 }));

  // Cifras y gráfico, 30 px más abajo para dejar sitio al motivo y al máximo del evento.
  push(`<g transform="translate(0 ${30 + extra})">`);
  const box = (x: number, label: string, value: string, note: string | null, noteColor: string) => {
    push(`<rect x="${x}" y="195" width="400" height="120" rx="14" fill="#f1f0ec"/>`);
    push(text(x + 24, 232, label, { size: 16, fill: C.ink3, weight: 700 }));
    push(text(x + 24, 285, value, { size: 40, fill: C.ink, weight: 800 }));
    if (note) push(text(x + 24, 306, note, { size: 15, fill: noteColor, weight: 700 }));
  };
  box(left, "ÚLTIMAS 3 HORAS", `${fmt(mm3h)} mm`, null, C.ink2);
  box(left + 430, "24 HORAS PREVIAS", prev != null ? `${fmt(prev)} mm` : "–", wet ? "suelo mojado" : null, "#dc2626");
  const event = input.event;
  box(left + 860, event?.ended ? "ÚLTIMO EVENTO" : "ESTE EVENTO", event ? `${fmt(event.totalMm)} mm` : "sin lluvia", null, C.ink2);
  if (event) push(text(left + 884, 306, `desde ${hourOf(event.start)} del ${dayOf(event.start)} · ${event.ended ? "terminó" : "sigue"}`, { size: 14, fill: C.ink2 }));

  // Lluvia de cada hora y en 3 horas
  const top = 400;
  const base = 760;
  push(text(left, 370, "Lluvia de cada hora (barras) y en 3 horas (línea)", { size: 22, fill: C.ink, weight: 700 }));
  const lines = SC_LINES[zone];
  const max = Math.max(lines[0].mm, ...shownSums, ...shown.map((point) => point.mm)) * 1.12;
  const y = (mm: number) => base - (Math.min(mm, max) / max) * (base - top);
  const slot = (right - left) / Math.max(1, shown.length);
  const { step } = axis(max / 1.12);
  for (let mm = 0; mm <= max; mm += step) {
    push(`<line x1="${left}" x2="${right}" y1="${y(mm)}" y2="${y(mm)}" stroke="${C.grid}"/>`);
    push(text(left - 10, y(mm) + 5, fmt(mm, 0), { size: 13, fill: C.ink3, anchor: "end" }));
  }
  for (const line of lines.filter((item) => item.mm <= max)) {
    push(`<line x1="${left}" x2="${right}" y1="${y(line.mm)}" y2="${y(line.mm)}" stroke="${line.color}" stroke-width="2" stroke-dasharray="9 6"/>`);
    push(text(right + 10, y(line.mm) + 6, `${line.mm} mm ${line.label}`, { size: 15, fill: line.color, weight: 700 }));
  }
  shown.forEach((point, index) => {
    if (point.mm > 0) push(`<rect x="${(left + index * slot + 2).toFixed(1)}" y="${y(point.mm).toFixed(1)}" width="${(slot - 4).toFixed(1)}" height="${(base - y(point.mm)).toFixed(1)}" rx="2" fill="#93c5fd"/>`);
    const date = new Date(Date.parse(point.time) - RECORD_OFFSET_MS);
    if (date.getUTCHours() % 3 === 0) {
      push(text(left + (index + 0.5) * slot, base + 24, hourOf(point.time), { size: 13.5, fill: C.ink2, anchor: "middle" }));
      if (date.getUTCHours() === 0 || index < 3) push(text(left + (index + 0.5) * slot, base + 44, dayOf(point.time), { size: 13, fill: C.ink3, anchor: "middle", weight: 700 }));
    }
  });
  const path = shownSums.map((mm, index) => `${index === 0 ? "M" : "L"}${(left + (index + 0.5) * slot).toFixed(1)},${y(mm).toFixed(1)}`).join(" ");
  push(`<path d="${path}" fill="none" stroke="${C.now}" stroke-width="4" stroke-linejoin="round"/>`);
  push(`<line x1="${left}" x2="${right}" y1="${base}" y2="${base}" stroke="#bdbcb6"/>`);
  (input.marks ?? []).forEach((mark, order) => {
    const index = shown.findIndex((point) => point.time === mark.time);
    if (index < 0) return;
    const mx = left + (index + 0.5) * slot;
    push(`<line x1="${mx}" x2="${mx}" y1="${top - 10 + order * 24}" y2="${base}" stroke="${mark.color}" stroke-width="2.5" stroke-dasharray="6 5"/>`);
    push(text(mx - 8, top + 4 + order * 24, mark.label, { size: 15, fill: mark.color, weight: 700, anchor: "end", halo: true }));
  });
  if (last) {
    const lx = left + (shown.length - 0.5) * slot;
    push(`<circle cx="${lx}" cy="${y(mm3h)}" r="7" fill="${C.now}" stroke="${C.surface}" stroke-width="2.5"/>`);
    push(text(lx, y(mm3h) + 30, `${fmt(mm3h)} mm`, { size: 16, fill: C.ink, weight: 800, anchor: "middle", halo: true }));
  }

  push(`</g>`);

  // Umbral de inundación de La Cascada (parte baja): dónde vamos frente a la curva.
  const height = santaCruzReportHeight() + extra;
  const basin = input.basin;
  push(
    basin
      ? criticalPanel(basin.points, basin.event, input.marks, SC_H - 170 + extra, left, right, input.island, basin.forecast, basin.soil, true)
      : criticalPanel(points, input.event, input.marks, SC_H - 170 + extra, left, right, input.island, input.forecast, input.soil),
  );

  // Pie
  const foot: string[] = [];
  if (input.sea) foot.push(`Mar: ${formatSeaLevel(input.sea.levelM)} respecto de su nivel medio (dato; no cambia la alerta).`);
  if (input.forecast?.hours.length) foot.push(`Pronóstico próximas 24 h: ${fmt(input.forecast.expected?.mm ?? input.forecast.totalMm)} mm.`);
  push(text(left, height - 150, foot.join("   "), { size: 16, fill: C.ink2 }));
  push(text(left, height - 100, `Fuente: ${input.network ?? "INAMHI"} · SATI. Horas de Ecuador continental (en Galápagos, una hora menos).`, { size: 13.5, fill: C.ink3 }));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" font-family="${FONT}"><rect width="${W}" height="${height}" fill="${C.surface}"/>${parts.join("")}</svg>`;
}

/** Alto que suma el panel del umbral de inundación. */
const CRITICAL_PANEL = 500;

/** Alto del reporte de Santa Cruz, con el umbral de inundación. */
function santaCruzReportHeight(): number {
  return SC_H + CRITICAL_PANEL;
}

/** Tormenta de la parte baja: horas de 1 mm o más; termina tras 3 horas sin llover (como la alerta). */
const STORM_MIN_MM = 1;
const STORM_GAP_HOURS = 3;

/** Dónde empezó la tormenta que sigue en la hora `index`; -1 si no hay tormenta en curso. */
function stormStart(points: readonly { mm: number }[], index: number): number {
  let start = -1;
  for (let at = index, dry = 0; at >= 0 && dry < STORM_GAP_HOURS; at--) {
    if (points[at].mm >= STORM_MIN_MM) {
      start = at;
      dry = 0;
    } else dry++;
  }
  return start;
}

/** La tormenta en curso frente a la curva de umbral. */
export interface StormMass {
  /** Cuándo empezó la tormenta: el inicio de su primera hora (ISO 8601). */
  startTime: string;
  /** Índice en los puntos de la primera hora de la tormenta; negativo si empezó antes del primer punto. */
  startIndex: number;
  /** Lluvia acumulada desde el inicio al final de cada hora (la primera es la hora 1). */
  mass: number[];
  /** Las curvas que cruzó, de la más baja a la más alta: la hora de la tormenta (1…) en que lo acumulado la alcanzó, y cuánto iba. */
  crosses: { curve: CascadaCurve; hour: number; mm: number }[];
  /** Lo acumulado a la última hora, sobre la primera curva. */
  share: number;
}

/**
 * La tormenta en curso: desde su primera hora de 1 mm o más (no desde las 00:00) hasta la última.
 * Manda el evento que calcula el servidor (mismo corte: 3 horas secas), que ve más
 * atrás que los puntos: si empezó antes del primer punto, lo que cayó antes (`carriedMm`) entra
 * repartido en esas horas. Sin evento, se busca el inicio en los puntos. null si no hay tormenta.
 * Cruza una curva cuando lo acumulado desde el inicio la alcanza.
 */
export function stormMass(points: readonly { mm: number; time: string }[], event?: RainEvent | null, soil: SoilState = "normal"): StormMass | null {
  if (points.length === 0 || event?.ended || event === null) return null;
  let startIndex: number;
  let before: number[] = [];
  if (event) {
    const first = Date.parse(points[0].time);
    const begin = Date.parse(event.start);
    // La hora de cada punto es la de su final: la primera de la tormenta termina una hora después de `start`.
    const missing = Math.round((first - begin) / 3_600_000) - 1;
    if (missing > 0) {
      before = Array.from({ length: missing }, () => event.carriedMm / missing);
      startIndex = -missing;
    } else startIndex = points.findIndex((point) => Date.parse(point.time) > begin);
    if (startIndex === -1) return null;
  } else {
    startIndex = stormStart(points, points.length - 1);
    if (startIndex < 0) return null;
  }
  const rain = [...before, ...points.slice(Math.max(0, startIndex)).map((point) => point.mm)];
  const round = (mm: number) => Math.round(mm * 10) / 10;
  let total = 0;
  const mass = rain.map((mm) => round((total += mm)));
  const crosses = CASCADA_CURVES.flatMap((curve) => {
    const index = mass.findIndex((mm, at) => mm >= curveMm(curve, at + 1, soil));
    return index === -1 ? [] : [{ curve, hour: index + 1, mm: mass[index] }];
  });
  const share = (mass.at(-1) ?? 0) / criticalMm(mass.length, soil);
  const startTime = new Date(Date.parse(points[0].time) + (startIndex - 1) * 3_600_000).toISOString();
  return { startTime, startIndex, mass, crosses, share };
}

/**
 * La última tormenta, ya terminada, para seguir viendo lo que acumuló; null si hay una en curso o ya salió de los puntos.
 * Sin cruces: las curvas que se dibujan son las del suelo de ahora, no las del que tenía al empezar.
 */
export function lastStorm(points: readonly { mm: number; time: string }[], event?: RainEvent | null): StormMass | null {
  if (!event?.ended || !event.lastRain) return null;
  const end = Date.parse(event.lastRain);
  const storm = stormMass(points.filter((point) => Date.parse(point.time) <= end), { ...event, ended: false });
  return storm && { ...storm, crosses: [] };
}

/** El porcentaje de la primera curva que se muestra mientras no la cruza: a lo más 99. */
export function stormPercent(storm: StormMass | null): number {
  return storm ? Math.min(99, Math.round(storm.share * 100)) : 0;
}

/** Cuándo termina una hora de la tormenta, contando desde 1 (ISO 8601). */
export const stormHourTime = (storm: StormMass, hour: number) => new Date(Date.parse(storm.startTime) + hour * 3_600_000).toISOString();

/**
 * Lo pronosticado a continuación de la tormenta, en horas desde que empezó; sin tormenta en curso,
 * desde cero y desde la primera hora pronosticada. Vacío sin pronóstico.
 */
export function stormForecast(storm: StormMass | null, forecast: RainForecast | null | undefined): { hour: number; mm: number }[] {
  const from = storm ? { hour: storm.mass.length, mm: storm.mass.at(-1) ?? 0 } : { hour: 0, mm: 0 };
  return forecastCurve(forecast, storm ? stormHourTime(storm, 1) : forecast?.hours[0]?.time, from, Infinity);
}

/** De qué lluvia habla el panel en Santa Cruz. */
export const BASIN_TEXT = "Lluvia promedio de la cuenca (parte alta y Puerto Ayora)";

/** Colores del gráfico del umbral: acumulado de la tormenta y línea de referencia. */
const STORM_COLORS = { mass: "#7c3aed", reference: "#9ca3af" };

/**
 * El umbral de inundación de La Cascada: las tres curvas (0,3 m, 1 m y 1,5 m de agua)
 * y lo acumulado de la tormenta desde su inicio (morado). Manda la curva más alta que alcanzó.
 */
function criticalPanel(points: readonly { mm: number; time: string }[], event: RainEvent | null | undefined, marks: GalapagosReportInput["marks"], y0: number, left: number, right: number, island: string, forecast?: RainForecast | null, soilNow?: SoilMoisture | null, isBasin = false): string {
  const parts: string[] = [];
  const push = (part: string) => parts.push(part);
  const soil = soilNow?.state ?? "normal";
  const reference = Math.round(criticalMm(1, soil));
  const storm = stormMass(points, event, soil);
  const ahead = stormForecast(storm, forecast);
  const past = lastStorm(points, event);
  const drawn = storm ?? past;
  const reached = storm?.crosses.at(-1) ?? null;
  // Neutro: no es la alerta (que manda arriba); solo toma color si cruzó una curva.
  const color = reached?.curve.color ?? C.ink;

  push(`<line x1="${left}" x2="${right + 80}" y1="${y0 - 20}" y2="${y0 - 20}" stroke="${C.grid}" stroke-width="2"/>`);
  push(text(left, y0 + 20, `Umbral de inundación de La Cascada (${island === "Santa Cruz" ? "" : "curva de Santa Cruz; "}referencia, no cambia la alerta)`, { size: 22, fill: C.ink, weight: 700 }));
  push(text(left, y0 + 72, reached ? `Cruzó la curva: ${reached.curve.label.toLowerCase()}` : `Vamos en ${stormPercent(storm)} % de la primera curva`, { size: 40, fill: color, weight: 800 }));
  const since = storm ? `${hourOf(storm.startTime)} del ${dayOf(storm.startTime)}` : "";
  let detail = `Sin tormenta en curso. La primera curva pide unos ${fmt(criticalMm(1, soil), 0)} mm en 1 h o ${fmt(criticalMm(3, soil), 0)} mm en 3 h.`;
  if (storm && reached) {
    const at = stormHourTime(storm, reached.hour);
    detail = `Tormenta desde las ${since}. Cruzó a las ${hourOf(at)} del ${dayOf(at)}: ${fmt(reached.mm)} mm acumulados en ${reached.hour} h (la curva pedía ${fmt(curveMm(reached.curve, reached.hour, soil), 0)} mm).`;
  } else if (storm) {
    detail = `Tormenta desde las ${since}: ${fmt(event?.totalMm ?? storm.mass.at(-1)!)} mm acumulados en ${storm.mass.length} h; para desbordarse harían falta ${fmt(criticalMm(storm.mass.length, soil), 0)} mm.`;
  }
  push(text(left, y0 + 104, detail, { size: 17, fill: C.ink2 }));
  push(text(left, y0 + 130, `${soilText(soilNow)}.${isBasin ? ` ${BASIN_TEXT}.` : ""}`, { size: 17, fill: C.ink2, weight: 700 }));

  const top = y0 + 150;
  const base = y0 + 400;
  const hours = drawn?.mass.length ?? 0;
  const span = Math.max(24, Math.ceil((hours + 1) / 6) * 6, Math.ceil((ahead.at(-1)?.hour ?? 0) / 6) * 6);
  const max = Math.max(150, curveMm(CASCADA_CURVES[2], span, soil), ahead.at(-1)?.mm ?? 0, ...(drawn?.mass ?? [])) * 1.1;
  const { step } = axis(max / 1.12);
  const x = (hour: number) => left + (hour / span) * (right - left);
  const y = (mm: number) => base - (mm / max) * (base - top);
  for (let mm = 0; mm <= max; mm += step) {
    push(`<line x1="${left}" x2="${right}" y1="${y(mm)}" y2="${y(mm)}" stroke="${C.grid}"/>`);
    push(text(left - 10, y(mm) + 5, fmt(mm, 0), { size: 13, fill: C.ink3, anchor: "end" }));
  }
  for (let hour = 0; hour <= span; hour += span > 36 ? 12 : 6) {
    push(`<line x1="${x(hour)}" x2="${x(hour)}" y1="${base}" y2="${base + 5}" stroke="${C.ink3}"/>`);
    push(text(x(hour), base + 24, `${hour} h`, { size: 13.5, fill: C.ink2, anchor: "middle" }));
  }
  push(`<line x1="${left}" x2="${right}" y1="${base}" y2="${base}" stroke="#bdbcb6"/>`);
  push(text((left + right) / 2, base + 50, storm ? `Horas desde que empezó la tormenta (${hourOf(storm.startTime)} del ${dayOf(storm.startTime)})` : ahead.length && !past ? "Horas desde ahora" : "Horas desde que empieza la tormenta", { size: 14, fill: C.ink3, anchor: "middle" }));
  push(`<text transform="translate(${left - 50} ${(top + base) / 2}) rotate(-90)" font-size="15" fill="${C.ink2}" text-anchor="middle">Lluvia (mm)</text>`);

  // Referencia en lo que pide la primera curva en 1 h, entrecortada y suave.
  push(`<line x1="${left}" x2="${right}" y1="${y(reference)}" y2="${y(reference)}" stroke="${STORM_COLORS.reference}" stroke-width="1.2" stroke-dasharray="6 6"/>`);
  push(text(right, y(reference) - 6, `${reference} mm (referencia)`, { size: 12.5, fill: STORM_COLORS.reference, anchor: "end" }));
  // Las tres curvas, desde cero, con su nombre al final (de arriba abajo, sin encimarse).
  let labelY = -Infinity;
  [...CASCADA_CURVES].reverse().forEach((curve) => {
    const path = Array.from({ length: span * 10 + 1 }, (_, index) => `${index === 0 ? "M" : "L"}${x(index / 10).toFixed(1)},${y(curveMm(curve, index / 10, soil)).toFixed(1)}`).join(" ");
    push(`<path d="${path}" fill="none" stroke="${curve.color}" stroke-width="3" stroke-dasharray="10 6"/>`);
    labelY = Math.max(labelY + 16, y(curveMm(curve, span, soil)) + 5);
    push(text(right + 8, labelY, curve.label, { size: 13, fill: curve.color, weight: 700 }));
  });

  if (drawn) {
    const mass = [`M${x(0)},${y(0)}`, ...drawn.mass.map((mm, index) => `L${x(index + 1).toFixed(1)},${y(mm).toFixed(1)}`)].join(" ");
    push(`<path d="${mass}" fill="none" stroke="${STORM_COLORS.mass}" stroke-width="3.5" stroke-linejoin="round"/>`);
  }
  if (storm) {
    (marks ?? []).forEach((mark) => {
      const index = points.findIndex((point) => point.time === mark.time) - storm.startIndex + 1;
      if (index < 1 || index > span) return;
      push(`<line x1="${x(index)}" x2="${x(index)}" y1="${top}" y2="${base}" stroke="${mark.color}" stroke-width="2.5" stroke-dasharray="6 5"/>`);
    });
    storm.crosses.forEach(({ curve, hour, mm }) => push(`<circle cx="${x(hour)}" cy="${y(mm)}" r="${8 + 5 * CASCADA_CURVES.indexOf(curve)}" fill="none" stroke="${curve.color}" stroke-width="2.5"/>`));
  }

  if (ahead.length) push(`<polyline points="${ahead.map((point) => `${x(point.hour).toFixed(1)},${y(point.mm).toFixed(1)}`).join(" ")}" fill="none" stroke="${C.ink3}" stroke-width="3.5" stroke-dasharray="3 6" stroke-linecap="round"/>`);

  // Leyenda.
  const legend: [string, string][] = [[past ? `Última tormenta, desde las ${hourOf(past.startTime)} del ${dayOf(past.startTime)}: ${fmt(past.mass.at(-1)!)} mm` : "Acumulado de la tormenta", "mass"]];
  if (ahead.length) legend.push([`Pronóstico${storm ? "" : " desde ahora"}: ~${fmt(ahead.at(-1)!.mm, 0)} mm`, "forecast"]);
  legend.forEach(([label, kind], index) => {
    const ly = top + 18 + index * 24;
    const lx = left + 16;
    if (kind === "mass") push(`<line x1="${lx}" x2="${lx + 30}" y1="${ly}" y2="${ly}" stroke="${STORM_COLORS.mass}" stroke-width="3.5"/>`);
    if (kind === "forecast") push(`<line x1="${lx}" x2="${lx + 30}" y1="${ly}" y2="${ly}" stroke="${C.ink3}" stroke-width="3.5" stroke-dasharray="3 6" stroke-linecap="round"/>`);
    push(text(lx + 42, ly + 5, label, { size: 14.5, fill: C.ink2, halo: true }));
  });
  return parts.join("");
}

/** Nombre del archivo: reporte_santa_cruz_20261114_0900.png. */
export function galapagosReportFileName(input: GalapagosReportInput): string {
  const { date, hourLabel } = lastDatum(input.now);
  // Las estaciones de otra red llevan su nombre: en Santa Cruz hay varias.
  const island = `${input.island}${input.network ? ` ${input.name ?? input.code}` : ""}`.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/_$/, "");
  return `reporte_${island}_${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}_${hourLabel.replace(":", "")}.png`;
}

/** Dibuja el reporte y lo descarga como PNG (2800 × 2320; con el pronóstico, 2800 × 2880). */
export async function downloadGalapagosReport(input: GalapagosReportInput): Promise<void> {
  const svg = input.zone ? santaCruzReportSvg(input) : galapagosReportSvg(input);
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("No se pudo dibujar el reporte"));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = W * SCALE;
    canvas.height = (input.zone ? santaCruzReportHeight() : (input.forecast?.hours.length ? H + FORECAST_PANEL : H) + CRITICAL_PANEL) * SCALE;
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("No se pudo generar la imagen");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = galapagosReportFileName(input);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  } finally {
    URL.revokeObjectURL(url);
  }
}
