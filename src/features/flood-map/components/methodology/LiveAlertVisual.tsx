"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { satiClientGet } from "@/lib/api/sati-client";
import { santaCruzBasinForecast, type ForecastStation } from "../../galapagos-forecast";
import { CASCADA_CURVES, curveMm, soilText, stormForecast, stormMass, type BasinRain, type RainForecast, type SoilState } from "../../galapagos-report";
import { RAIN_EVENTS, type EventId, type RainEvent } from "./methodology-data";
import { at, clock, crossings, Replay, running, useProgress, useSeen } from "./visuals";

interface Live {
  basin: BasinRain;
  /** Pronóstico de la cuenca: el esperado y los extremos de su rango. */
  forecast: RainForecast | null;
  low: RainForecast | null;
  high: RainForecast | null;
}

const REFRESH_MS = 5 * 60_000;
const HOUR_MS = 3_600_000;
const OBSERVED = "#0d9488";
const FORECAST = "#db2777";
const OBSERVED_LIGHT = "#2dd4bf";
const FORECAST_LIGHT = "#f472b6";
const formatMm = (mm: number) => mm.toLocaleString("es-EC", { maximumFractionDigits: 1 });

/** La lluvia de la cuenca y su pronóstico, los mismos del popup de las estaciones; se renuevan cada 5 minutos. */
function useLive(): Live | "loading" | "error" {
  const [live, setLive] = useState<Live | "loading" | "error">("loading");
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const { basin, stations } = await satiClientGet<{ basin?: BasinRain | null; stations: ForecastStation[] }>("/galapagos-rain", undefined, controller.signal);
        if (!basin) throw new Error("Sin lluvia de la cuenca");
        const [forecast, low, high] = await Promise.all([santaCruzBasinForecast(stations), santaCruzBasinForecast(stations, "lowMm"), santaCruzBasinForecast(stations, "highMm")]).catch(() => [null, null, null]);
        if (!controller.signal.aborted) setLive({ basin, forecast, low, high });
      } catch {
        // Si falla una renovación, queda lo último que se vio.
        if (!controller.signal.aborted) setLive((now) => (typeof now === "string" ? "error" : now));
      }
    };
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, []);
  return live;
}

type ViewId = "live" | EventId;
const VIEWS: { id: ViewId; label: string }[] = [
  { id: "live", label: "Ahora" },
  { id: "30oct", label: "30 de octubre" },
  { id: "21nov", label: "21 de noviembre" },
];

export function LiveAlertVisual({ active }: { active: boolean }) {
  const live = useLive();
  const [id, setId] = useState<ViewId>("30oct");
  const [round, setRound] = useState(0);
  const key = `${id}-${round}`;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Elegir momento">
        {VIEWS.map((view) => (
          <button
            key={view.id}
            type="button"
            onClick={() => setId(view.id)}
            aria-pressed={view.id === id}
            className={cn("flex items-center gap-2 rounded-full px-3 py-1.5 text-[0.8em] font-semibold transition", view.id === id ? "bg-slate-900 text-white shadow" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100")}
          >
            {view.id === "live" && <span className="size-2.5 shrink-0 animate-pulse rounded-full bg-red-600" />}
            {view.label}
          </button>
        ))}
        <Replay onClick={() => setRound((r) => r + 1)} />
      </div>
      {id !== "live" ? (
        <PastAlert key={key} id={id} active={active} />
      ) : typeof live === "string" ? (
        <p className="py-16 text-center text-slate-500">{live === "loading" ? "Cargando la lluvia…" : "No se pudo cargar la lluvia."}</p>
      ) : (
        <LiveAlert key={key} live={live} active={active} />
      )}
    </div>
  );
}

/** Una tormenta pasada, solo con lo que se observó: la lluvia avanza hora por hora y marca cuándo cruzó cada curva. */
function PastAlert({ id, active }: { id: EventId; active: boolean }) {
  const ev = RAIN_EVENTS.find((event) => event.id === id)!;
  const [ref, seen] = useSeen<HTMLDivElement>();
  const progress = useProgress(active && seen, ev.mm.length * 600);
  const [picked, setPicked] = useState<number | null>(null);
  const hours = ev.mm.length;
  const t = picked ?? progress * hours;
  const rain = running(ev.mm);
  const crosses = crossings(rain, ev.soil, ev.start).filter((cross) => cross.hour <= t);
  const crossed = crosses.at(-1);
  const verdict = crossed ? { text: `Cruzó la curva de ${crossed.curve.label} a las ${crossed.time}`, color: crossed.curve.color } : { text: "Todavía no alcanza la primera curva", color: "#15803d" };
  return (
    <div ref={ref} className="space-y-3">
      <Legend>{soilText({ state: ev.soil, mm5d: ev.before })}</Legend>
      <div className="grid items-center gap-4 lg:grid-cols-[1.75fr_1fr]">
        <Chart soil={ev.soil} start={ev.start} now={hours} t={t} cursor={t} total={rain} fan={null} crosses={crosses.map(({ curve, hour }) => ({ curve, hour, mm: rain[hour] }))} span={20} peak={rain[hours]} summary={verdict.text} past />
        <Panel time={clock(ev.start, Math.round(t))} kind="Lluvia observada" mm={at(rain, t)} need={curveMm(CASCADA_CURVES[0], Math.max(1, t), ev.soil)} color={OBSERVED_LIGHT} slider={{ label: "Recorre las horas", min: 0, max: hours, value: Math.round(t), onChange: setPicked }} verdict={verdict} />
      </div>
    </div>
  );
}

/**
 * Las tres curvas con la lluvia observada hasta ahora y, desde ahí, el abanico del pronóstico (bajo, esperado y alto). Sin tormenta en curso, sigue desde
 * la última mientras esté en los puntos (desde las 00:00 de ayer), pero sin decir que cruzó: el sistema ya la cerró.
 */
function LiveAlert({ live: { basin, forecast, low, high }, active }: { live: Live; active: boolean }) {
  const [ref, seen] = useSeen<HTMLDivElement>();
  const progress = useProgress(active && seen, 7000);
  const [picked, setPicked] = useState<number | null>(null);

  const { points, event } = basin;
  const soil = basin.soil?.state ?? "normal";
  const current = stormMass(points, event, soil);
  const recent = event?.ended && points.length > 0 && Date.parse(event.start) >= Date.parse(points[0].time) - HOUR_MS;
  const storm = current ?? (recent ? stormMass(points, { ...event, ended: false }, soil) : null);
  const now = storm?.mass.length ?? 0;
  const origin = storm ? Date.parse(storm.startTime) : Date.parse(forecast?.hours[0]?.time ?? points.at(-1)?.time ?? "") - HOUR_MS;
  const island = new Date(origin - 6 * HOUR_MS);
  const start: RainEvent["start"] = [island.getUTCFullYear(), island.getUTCMonth() + 1, island.getUTCDate(), island.getUTCHours()];
  const label = (hour: number) => clock(start, hour);

  // Lo acumulado al final de cada hora: observado y, después, pronosticado.
  const series = (source: RainForecast | null) => {
    const sums = [0, ...(storm?.mass ?? [])];
    for (const { hour, mm } of stormForecast(storm, source)) {
      if (hour <= now || hour > now + 24) continue;
      while (sums.length < hour) sums.push(sums[sums.length - 1]);
      sums[hour] = mm;
    }
    return sums;
  };
  const total = series(forecast);
  const lowest = series(low);
  const highest = series(high);
  const end = total.length - 1;
  const fan = end > now && lowest.length === total.length && highest.length === total.length;
  const t = picked ?? progress * end;
  const mm = at(total, t);
  const need = curveMm(CASCADA_CURVES[0], Math.max(1, t), soil);

  // Con el pronóstico, ¿alcanza una curva? Sin tormenta en curso, la próxima lluvia cuenta desde cero, como en el sistema.
  const next = stormForecast(current, forecast);
  const reaches = (curve: (typeof CASCADA_CURVES)[number], points = next) => points.find((point) => point.hour > 0 && point.mm >= curveMm(curve, point.hour, soil));
  const crossed = current?.crosses.at(-1);
  const coming = current && [...CASCADA_CURVES].reverse().map((curve) => ({ curve, point: reaches(curve) })).find(({ curve, point }) => point && !current.crosses.some((c) => c.curve.key === curve.key));
  const verdict = crossed
    ? { text: `Cruzó la curva de ${crossed.curve.label} a las ${label(crossed.hour).time}`, color: crossed.curve.color }
    : coming?.point
      ? { text: `Con el pronóstico cruzaría la curva de ${coming.curve.label} a las ${label(coming.point.hour).time}`, color: coming.curve.color }
      : next.length === 0
        ? { text: "Sin pronóstico por ahora", color: "#475569" }
        : reaches(CASCADA_CURVES[0])
          ? { text: "El pronóstico alcanza la primera curva", color: CASCADA_CURVES[0].color }
          : reaches(CASCADA_CURVES[0], stormForecast(current, high))
            ? { text: "Solo el pronóstico alto alcanza la primera curva", color: CASCADA_CURVES[0].color }
            : { text: "El pronóstico no alcanza la primera curva", color: "#15803d" };

  const observed = t <= now && now > 0;
  return (
    <div ref={ref} className="space-y-3">
      <Legend forecast>
        En vivo · {current ? "tormenta en curso" : "sin tormenta en curso"} · {soilText(basin.soil)}
      </Legend>
      <div className="grid items-center gap-4 lg:grid-cols-[1.75fr_1fr]">
        <Chart soil={soil} start={start} now={now} t={t} cursor={t} total={total} fan={fan ? { lowest, highest } : null} crosses={current?.crosses.filter((cross) => cross.hour <= t) ?? []} span={Math.max(12, end)} peak={Math.max(...highest)} summary={verdict.text} />
        <Panel
          time={label(Math.round(t))}
          kind={observed ? "Lluvia observada" : t > now ? "Con el pronóstico" : "Ahora"}
          mm={mm}
          need={need}
          color={t > now ? FORECAST_LIGHT : OBSERVED_LIGHT}
          slider={end > 0 ? { label: "Recorre las horas", min: 0, max: end, value: Math.round(t), onChange: setPicked } : null}
          verdict={verdict}
        >
          {t > now && fan && (
            <p className="text-right text-[0.85em] text-pink-300 tabular-nums">
              entre {Math.round(at(lowest, t))} y {Math.round(at(highest, t))} mm
            </p>
          )}
        </Panel>
      </div>
    </div>
  );
}

/** De qué momento y suelo se trata, y qué es cada línea. */
function Legend({ forecast = false, children }: { forecast?: boolean; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.8em] font-semibold text-slate-700">
      <span>{children}</span>
      <span className="ml-auto flex items-center gap-4">
        <span className="flex items-center gap-1.5" style={{ color: OBSERVED }}><span className="w-6 border-t-4" style={{ borderColor: OBSERVED }} /> Observado</span>
        {forecast && <span className="flex items-center gap-1.5" style={{ color: FORECAST }}><span className="w-6 border-t-4 border-dashed" style={{ borderColor: FORECAST }} /> Pronóstico</span>}
      </span>
    </div>
  );
}

interface PanelProps {
  time: { time: string; day: string };
  kind: string;
  mm: number;
  /** Lluvia con que se alcanza la primera curva a esa hora. */
  need: number;
  color: string;
  slider: { label: string; min: number; max: number; value: number; onChange: (value: number) => void } | null;
  verdict: { text: string; color: string };
  children?: ReactNode;
}

/** Las cifras de la hora elegida, el control para moverse y el aviso. */
function Panel({ time, kind, mm, need, color, slider, verdict, children }: PanelProps) {
  const share = mm / need;
  return (
    <div className="space-y-3 text-[0.85em]">
      <div className="rounded-xl bg-slate-900 p-4 text-white">
        <p className="flex items-baseline justify-between gap-2">
          <strong className="text-[1.4em] leading-none tabular-nums">{time.time}</strong>
          <span className="text-slate-300">{time.day}</span>
        </p>
        <p className="mt-1 font-semibold" style={{ color }}>{kind}</p>
        <p className="mt-2 flex items-baseline justify-between"><span className="text-slate-300">Acumulado</span><strong className="text-[1.4em] leading-none tabular-nums">{formatMm(mm)} mm</strong></p>
        {children}
        <p className="mt-1 flex items-baseline justify-between"><span className="text-slate-300">Se desborda con</span><strong className="tabular-nums">{Math.round(need)} mm</strong></p>
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-700">
          <div className="h-full rounded-full" style={{ width: `${Math.min(100, share * 100)}%`, backgroundColor: share >= 1 ? "#ef4444" : color }} />
        </div>
      </div>
      {slider && (
        <label className="block text-slate-600">
          {slider.label}
          <input type="range" min={slider.min} max={slider.max} step={1} value={slider.value} onChange={(e) => slider.onChange(Number(e.target.value))} onKeyDown={(e) => e.stopPropagation()} style={{ accentColor: color }} className="mt-1 w-full" />
        </label>
      )}
      <p className="font-bold" style={{ color: verdict.color }}>{verdict.text}</p>
    </div>
  );
}

interface ChartProps {
  soil: SoilState;
  /** Inicio de la tormenta: [año, mes (1-12), día, hora] de Galápagos. */
  start: RainEvent["start"];
  /** Hora de la tormenta hasta la que hay lluvia observada. */
  now: number;
  /** Hora hasta la que se dibuja. */
  t: number;
  /** Hora que marca el punto. */
  cursor: number;
  /** Lo acumulado al final de cada hora: observado hasta `now` y después pronosticado. */
  total: number[];
  fan: { lowest: number[]; highest: number[] } | null;
  crosses: { curve: (typeof CASCADA_CURVES)[number]; hour: number; mm: number }[];
  span: number;
  /** Lo más que se acumula, para la escala. */
  peak: number;
  summary: string;
  /** Tormenta pasada: sin la marca de «Ahora». */
  past?: boolean;
}

function Chart({ soil, start, now, t, cursor, total, fan, crosses, span, peak, summary, past = false }: ChartProps) {
  const label = (hour: number) => clock(start, hour);
  const mm = at(total, cursor);
  const W = 760, H = 470, L = 58, R = 116, T = 26, FLOOR = 318, BARS = 428;
  const top = Math.max(curveMm(CASCADA_CURVES[2], span, soil), peak) * 1.06;
  const step = top > 160 ? 50 : 25;
  const x = (hour: number) => L + (hour / span) * (W - L - R);
  const y = (value: number) => FLOOR - (value / top) * (FLOOR - T);
  const hourly = total.slice(1).map((value, i) => Math.max(0, value - total[i]));
  const barTop = Math.max(10, ...hourly);
  const bar = (value: number) => (value / barTop) * 66;
  const path = (from: number, to: number, sums = total) => [`${x(from)},${y(at(sums, from))}`, ...sums.map((value, i) => ({ value, i })).filter(({ i }) => i > from && i < to).map(({ value, i }) => `${x(i)},${y(value)}`), `${x(to)},${y(at(sums, to))}`].join(" ");
  const every = span > 30 ? 6 : span > 14 ? 4 : 2;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Lluvia observada y pronosticada en la cuenca frente a las tres curvas de La Cascada. ${summary}.`}>
      {!past && <rect x={x(now)} y={T} width={x(span) - x(now)} height={BARS - T} fill={FORECAST} opacity=".05" />}
      {Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step).map((value) => (
        <g key={value}>
          <line x1={L} x2={W - R} y1={y(value)} y2={y(value)} stroke="#e2e8f0" />
          <text x={L - 8} y={y(value) + 4} textAnchor="end" fontSize="13" fill="#64748b">{value}</text>
        </g>
      ))}
      <text x={16} y={(T + FLOOR) / 2} textAnchor="middle" fontSize="13" fill="#475569" transform={`rotate(-90 16 ${(T + FLOOR) / 2})`}>Lluvia acumulada (mm)</text>
      {CASCADA_CURVES.map((curve, i) => (
        <g key={curve.key}>
          <polyline points={Array.from({ length: 121 }, (_, k) => Math.max(0.05, (k / 120) * span)).map((hour) => `${x(hour)},${y(curveMm(curve, hour, soil))}`).join(" ")} fill="none" stroke={curve.color} strokeWidth="3" />
          <text x={W - R + 6} y={y(curveMm(curve, span, soil)) + [9, 5, 0][i]} fontSize="13" fontWeight="700" fill={curve.color}>{curve.label}</text>
        </g>
      ))}
      {hourly.map((value, i) => (
        <rect key={i} x={x(i) + 1} y={BARS - bar(value)} width={Math.max(1, x(1) - x(0) - 2)} height={bar(value)} fill={i < now ? OBSERVED : FORECAST} opacity={t > i ? 1 : 0.25} />
      ))}
      <text x={L} y={FLOOR + 22} fontSize="13" fontWeight="700" fill="#475569">Lluvia de cada hora (mm)</text>
      <text x={L - 8} y={BARS - 62} textAnchor="end" fontSize="13" fill="#64748b">{Math.round(barTop)}</text>
      <line x1={L} x2={W - R} y1={BARS} y2={BARS} stroke="#94a3b8" />
      {Array.from({ length: Math.floor(span / every) + 1 }, (_, i) => i * every).map((hour) => (
        <text key={hour} x={x(hour)} y={BARS + 18} textAnchor="middle" fontSize="13" fill="#64748b">{label(hour).time}</text>
      ))}
      <text x={(L + W - R) / 2} y={H - 4} textAnchor="middle" fontSize="13" fill="#475569">Hora de Galápagos</text>
      {!past && (
        <>
          <line x1={x(now)} x2={x(now)} y1={T} y2={BARS} stroke="#0f172a" strokeWidth="1.5" strokeDasharray="4 4" />
          <text x={x(now)} y={T - 9} textAnchor={now === 0 ? "start" : "middle"} fontSize="15" fontWeight="700" fill="#0f172a">Ahora</text>
        </>
      )}
      {now > 0 && <polyline points={path(0, Math.min(t, now))} fill="none" stroke={OBSERVED} strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />}
      {t > now && fan && (
        <>
          <polygon points={`${path(now, t, fan.highest)} ${path(now, t, fan.lowest).split(" ").reverse().join(" ")}`} fill={FORECAST} opacity=".14" />
          <polyline points={path(now, t, fan.highest)} fill="none" stroke={FORECAST} strokeWidth="2.5" strokeDasharray="8 6" />
          <polyline points={path(now, t, fan.lowest)} fill="none" stroke={FORECAST} strokeWidth="2.5" strokeDasharray="8 6" />
        </>
      )}
      {t > now && <polyline points={path(now, t)} fill="none" stroke={FORECAST} strokeWidth="4.5" strokeDasharray="10 6" />}
      {crosses.map(({ curve, hour, mm: value }, i) => (
        <circle key={curve.key} cx={x(hour)} cy={y(value)} r={9 + i * 4} fill="none" stroke={curve.color} strokeWidth="3" />
      ))}
      <line x1={x(cursor)} x2={x(cursor)} y1={y(mm)} y2={BARS} stroke={cursor > now ? FORECAST : OBSERVED} strokeWidth="1" opacity=".5" />
      <circle cx={x(cursor)} cy={y(mm)} r="7" fill={cursor > now ? FORECAST : OBSERVED} stroke="#fff" strokeWidth="2" />
    </svg>
  );
}
