"use client";

import { useEffect, useState } from "react";
import { satiClientGet } from "@/lib/api/sati-client";
import { santaCruzBasinForecast, type ForecastStation } from "../../galapagos-forecast";
import { CASCADA_CURVES, curveMm, soilText, stormForecast, stormMass, type BasinRain, type RainForecast } from "../../galapagos-report";
import { at, clock, Replay, useProgress, useSeen } from "./visuals";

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

export function LiveAlertVisual({ active }: { active: boolean }) {
  const live = useLive();
  const [round, setRound] = useState(0);
  if (typeof live === "string") return <p className="py-16 text-center text-slate-500">{live === "loading" ? "Cargando la lluvia…" : "No se pudo cargar la lluvia."}</p>;
  return <LiveAlert key={round} live={live} active={active} onReplay={() => setRound((r) => r + 1)} />;
}

/**
 * Las tres curvas con la lluvia observada hasta ahora y, desde ahí, el abanico del pronóstico (bajo, esperado y alto). Sin tormenta en curso, sigue desde
 * la última mientras esté en los puntos (desde las 00:00 de ayer), pero sin decir que cruzó: el sistema ya la cerró.
 */
function LiveAlert({ live: { basin, forecast, low, high }, active, onReplay }: { live: Live; active: boolean; onReplay: () => void }) {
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
  const label = (hour: number) => clock([island.getUTCFullYear(), island.getUTCMonth() + 1, island.getUTCDate(), island.getUTCHours()], hour);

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
  const share = mm / need;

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

  const span = Math.max(12, end);
  const W = 760, H = 470, L = 58, R = 116, T = 26, FLOOR = 318, BARS = 428;
  const top = Math.max(curveMm(CASCADA_CURVES[2], span, soil), ...highest) * 1.06;
  const step = top > 160 ? 50 : 25;
  const x = (hour: number) => L + (hour / span) * (W - L - R);
  const y = (value: number) => FLOOR - (value / top) * (FLOOR - T);
  const hourly = total.slice(1).map((value, i) => Math.max(0, value - total[i]));
  const barTop = Math.max(10, ...hourly);
  const bar = (value: number) => (value / barTop) * 66;
  const path = (from: number, to: number, sums = total) => [`${x(from)},${y(at(sums, from))}`, ...sums.map((value, i) => ({ value, i })).filter(({ i }) => i > from && i < to).map(({ value, i }) => `${x(i)},${y(value)}`), `${x(to)},${y(at(sums, to))}`].join(" ");
  const every = span > 30 ? 6 : span > 14 ? 4 : 2;
  const observed = t <= now && now > 0;

  return (
    <div ref={ref} className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Replay onClick={onReplay} />
        <span className="flex items-center gap-2 text-[0.8em] font-semibold text-slate-700">
          <span className="size-2.5 shrink-0 animate-pulse rounded-full bg-red-600" /> En vivo · {current ? "tormenta en curso" : "sin tormenta en curso"} · {soilText(basin.soil)}
        </span>
        <span className="ml-auto flex items-center gap-4 text-[0.8em] font-semibold">
          <span className="flex items-center gap-1.5" style={{ color: OBSERVED }}><span className="w-6 border-t-4" style={{ borderColor: OBSERVED }} /> Observado</span>
          <span className="flex items-center gap-1.5" style={{ color: FORECAST }}><span className="w-6 border-t-4 border-dashed" style={{ borderColor: FORECAST }} /> Pronóstico</span>
        </span>
      </div>
      <div className="grid items-center gap-4 lg:grid-cols-[1.75fr_1fr]">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Lluvia observada y pronosticada en la cuenca frente a las tres curvas de La Cascada. ${verdict.text}.`}>
          <rect x={x(now)} y={T} width={x(span) - x(now)} height={BARS - T} fill={FORECAST} opacity=".05" />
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
          <line x1={x(now)} x2={x(now)} y1={T} y2={BARS} stroke="#0f172a" strokeWidth="1.5" strokeDasharray="4 4" />
          <text x={x(now)} y={T - 9} textAnchor={now === 0 ? "start" : "middle"} fontSize="15" fontWeight="700" fill="#0f172a">Ahora</text>
          {now > 0 && <polyline points={path(0, Math.min(t, now))} fill="none" stroke={OBSERVED} strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />}
          {t > now && fan && (
            <>
              <polygon points={`${path(now, t, highest)} ${path(now, t, lowest).split(" ").reverse().join(" ")}`} fill={FORECAST} opacity=".14" />
              <polyline points={path(now, t, highest)} fill="none" stroke={FORECAST} strokeWidth="2.5" strokeDasharray="8 6" />
              <polyline points={path(now, t, lowest)} fill="none" stroke={FORECAST} strokeWidth="2.5" strokeDasharray="8 6" />
            </>
          )}
          {t > now && <polyline points={path(now, t)} fill="none" stroke={FORECAST} strokeWidth="4.5" strokeDasharray="10 6" />}
          {current?.crosses.filter((c) => c.hour <= t).map(({ curve, hour, mm: value }, i) => (
            <circle key={curve.key} cx={x(hour)} cy={y(value)} r={9 + i * 4} fill="none" stroke={curve.color} strokeWidth="3" />
          ))}
          <line x1={x(t)} x2={x(t)} y1={y(mm)} y2={BARS} stroke={t > now ? FORECAST : OBSERVED} strokeWidth="1" opacity=".5" />
          <circle cx={x(t)} cy={y(mm)} r="7" fill={t > now ? FORECAST : OBSERVED} stroke="#fff" strokeWidth="2" />
        </svg>
        <div className="space-y-3 text-[0.85em]">
          <div className="rounded-xl bg-slate-900 p-4 text-white">
            <p className="flex items-baseline justify-between gap-2">
              <strong className="text-[1.4em] leading-none tabular-nums">{label(Math.round(t)).time}</strong>
              <span className="text-slate-300">{label(Math.round(t)).day}</span>
            </p>
            <p className={observed ? "mt-1 font-semibold text-teal-300" : "mt-1 font-semibold text-pink-300"}>{observed ? "Lluvia observada" : t > now ? "Con el pronóstico" : "Ahora"}</p>
            <p className="mt-2 flex items-baseline justify-between"><span className="text-slate-300">Acumulado</span><strong className="text-[1.4em] leading-none tabular-nums">{formatMm(mm)} mm</strong></p>
            {t > now && fan && <p className="text-right text-[0.85em] text-pink-300 tabular-nums">entre {Math.round(at(lowest, t))} y {Math.round(at(highest, t))} mm</p>}
            <p className="mt-1 flex items-baseline justify-between"><span className="text-slate-300">Se desborda con</span><strong className="tabular-nums">{Math.round(need)} mm</strong></p>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-700">
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, share * 100)}%`, backgroundColor: share >= 1 ? "#ef4444" : t > now ? "#f472b6" : "#2dd4bf" }} />
            </div>
          </div>
          {end > 0 && (
            <label className="block text-slate-600">
              Recorre las horas
              <input type="range" min={0} max={end} step={1} value={Math.round(t)} onChange={(e) => setPicked(Number(e.target.value))} onKeyDown={(e) => e.stopPropagation()} className="mt-1 w-full accent-pink-600" />
            </label>
          )}
          <p className="font-bold" style={{ color: verdict.color }}>{verdict.text}</p>
        </div>
      </div>
    </div>
  );
}
