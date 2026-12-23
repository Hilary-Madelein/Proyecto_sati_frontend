"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { CASCADA_CURVES, curveMm, soilText, type SoilState } from "../../galapagos-report";
import { RAIN_EVENTS, type RainEvent } from "./methodology-data";
import { at, clock, crossings, Replay, running, useProgress, useSeen } from "./visuals";

const OBSERVED = "#0d9488";
const FORECAST = "#db2777";
const OBSERVED_LIGHT = "#2dd4bf";
const FORECAST_LIGHT = "#f472b6";
const formatMm = (mm: number) => mm.toLocaleString("es-EC", { maximumFractionDigits: 1 });

const STORM = RAIN_EVENTS[0];
/** Las 19:00 del 30 de octubre: hasta ahí, lluvia observada. */
const NOW = 5;
/**
 * Pronóstico SIMULADO, solo para explicar cómo se usa: lluvia de cada una de las 12 horas siguientes (mm). No es el
 * que había ese día. El bajo y el alto son esta misma lluvia por su factor.
 */
const SIMULATED = [16, 26, 34, 32, 24, 18, 12, 9, 7, 5, 3, 2];
const SCENARIOS = [
  { id: "low", label: "Bajo", factor: 0.8 },
  { id: "expected", label: "Esperado", factor: 1 },
  { id: "high", label: "Alto", factor: 1.3 },
] as const;
type ScenarioId = (typeof SCENARIOS)[number]["id"];

/** Lo acumulado al final de cada hora: lo observado y, desde `NOW`, el pronóstico simulado. */
const totals = (id: ScenarioId) => running([...STORM.mm.slice(0, NOW), ...SIMULATED.map((mm) => mm * SCENARIOS.find((scenario) => scenario.id === id)!.factor)]);
const TOTALS = { low: totals("low"), expected: totals("expected"), high: totals("high") };
const END = NOW + SIMULATED.length;

export function OperationVisual({ active }: { active: boolean }) {
  const [round, setRound] = useState(0);
  return <Operation key={round} active={active} onReplay={() => setRound((r) => r + 1)} />;
}

/** Cómo se complementan: la lluvia observada hasta las 19:00 y, desde ahí, el abanico del pronóstico contra las tres curvas. */
function Operation({ active, onReplay }: { active: boolean; onReplay: () => void }) {
  const [ref, seen] = useSeen<HTMLDivElement>();
  const progress = useProgress(active && seen, 9000);
  const [picked, setPicked] = useState<number | null>(null);
  const [id, setId] = useState<ScenarioId>("expected");
  const t = picked ?? progress * END;
  const total = TOTALS[id];
  const crosses = crossings(total, STORM.soil, STORM.start).filter((cross) => cross.hour <= t);
  const crossed = crosses.at(-1);
  const verdict = crossed
    ? { text: `Cruzaría la curva de ${crossed.curve.label} a las ${crossed.time}: aviso ${crossed.hour - NOW} horas antes`, color: crossed.curve.color }
    : { text: "Todavía no alcanza la primera curva", color: "#15803d" };
  return (
    <div ref={ref} className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Elegir pronóstico">
        <span className="text-[0.8em] text-slate-600">Pronóstico:</span>
        {SCENARIOS.map((scenario) => (
          <button
            key={scenario.id}
            type="button"
            onClick={() => {
              setId(scenario.id);
              setPicked(END);
            }}
            aria-pressed={scenario.id === id}
            className={cn("rounded-full px-3 py-1.5 text-[0.8em] font-semibold transition", scenario.id === id ? "bg-pink-600 text-white shadow" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100")}
          >
            {scenario.label}
          </button>
        ))}
        <Replay onClick={onReplay} />
      </div>
      <Legend>
        30 de octubre · {soilText({ state: STORM.soil, mm5d: STORM.before })}
      </Legend>
      <div className="grid items-center gap-4 lg:grid-cols-[1.75fr_1fr]">
        <Chart soil={STORM.soil} start={STORM.start} now={NOW} t={t} total={total} fan={{ lowest: TOTALS.low, highest: TOTALS.high }} crosses={crosses.map(({ curve, hour }) => ({ curve, hour, mm: total[hour] }))} span={END} peak={TOTALS.high[END]} summary={verdict.text} />
        <Panel
          time={clock(STORM.start, Math.round(t))}
          kind={t <= NOW ? "Lluvia observada" : "Con el pronóstico simulado"}
          mm={at(total, t)}
          need={curveMm(CASCADA_CURVES[0], Math.max(1, t), STORM.soil)}
          color={t > NOW ? FORECAST_LIGHT : OBSERVED_LIGHT}
          slider={{ min: 0, max: END, value: Math.round(t), onChange: setPicked }}
          verdict={verdict}
        >
          {t > NOW && (
            <p className="text-right text-[0.85em] text-pink-300 tabular-nums">
              entre {Math.round(at(TOTALS.low, t))} y {Math.round(at(TOTALS.high, t))} mm
            </p>
          )}
        </Panel>
      </div>
    </div>
  );
}

/** De qué momento y suelo se trata, y qué es cada línea. */
function Legend({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.8em] font-semibold text-slate-700">
      <span>{children}</span>
      <span className="ml-auto flex items-center gap-4">
        <span className="flex items-center gap-1.5" style={{ color: OBSERVED }}><span className="w-6 border-t-4" style={{ borderColor: OBSERVED }} /> Observado</span>
        <span className="flex items-center gap-1.5" style={{ color: FORECAST }}><span className="w-6 border-t-4 border-dashed" style={{ borderColor: FORECAST }} /> Pronóstico simulado</span>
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
  slider: { min: number; max: number; value: number; onChange: (value: number) => void };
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
      <label className="block text-slate-600">
          Recorre las horas
          <input type="range" min={slider.min} max={slider.max} step={1} value={slider.value} onChange={(e) => slider.onChange(Number(e.target.value))} onKeyDown={(e) => e.stopPropagation()} style={{ accentColor: color }} className="mt-1 w-full" />
      </label>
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
  /** Hora hasta la que se dibuja, que marca el punto. */
  t: number;
  /** Lo acumulado al final de cada hora: observado hasta `now` y después pronosticado. */
  total: number[];
  fan: { lowest: number[]; highest: number[] };
  crosses: { curve: (typeof CASCADA_CURVES)[number]; hour: number; mm: number }[];
  span: number;
  /** Lo más que se acumula, para la escala. */
  peak: number;
  summary: string;
}

function Chart({ soil, start, now, t, total, fan, crosses, span, peak, summary }: ChartProps) {
  const label = (hour: number) => clock(start, hour);
  const mm = at(total, t);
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
      <text x={x(now)} y={T - 9} textAnchor="middle" fontSize="15" fontWeight="700" fill="#0f172a">Ahora, {label(now).time}</text>
      <polyline points={path(0, Math.min(t, now))} fill="none" stroke={OBSERVED} strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
      {t > now && (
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
      <line x1={x(t)} x2={x(t)} y1={y(mm)} y2={BARS} stroke={t > now ? FORECAST : OBSERVED} strokeWidth="1" opacity=".5" />
      <circle cx={x(t)} cy={y(mm)} r="7" fill={t > now ? FORECAST : OBSERVED} stroke="#fff" strokeWidth="2" />
    </svg>
  );
}
