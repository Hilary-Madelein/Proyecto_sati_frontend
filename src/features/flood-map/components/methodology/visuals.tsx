"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { CASCADA_CURVES, curveMm, type SoilState } from "../../galapagos-report";
import { BEFORE_30OCT, MODEL_FLOW, MODEL_OVERFLOW, RAIN_EVENTS, VIDEO_HOURS_PER_SECOND, type EventId, type RainEvent } from "./methodology-data";

/* ---------- Utilidades de animación ---------- */

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Avance de 0 a 1 en `ms` milisegundos mientras `run` es verdadero (sin animación si el usuario la redujo). */
function useProgress(run: boolean, ms: number) {
  const [p, setP] = useState(() => (reducedMotion() ? 1 : 0));
  useEffect(() => {
    if (!run || reducedMotion()) return;
    let frame = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const v = Math.min(1, (now - t0) / ms);
      setP(v);
      if (v < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [run, ms]);
  return p;
}

/** Verdadero desde que el elemento se ve en pantalla (para que la animación arranque al llegar a él). */
function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || seen) return;
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && setSeen(true), { threshold: 0.35 });
    io.observe(node);
    return () => io.disconnect();
  }, [seen]);
  return [ref, seen] as const;
}

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const two = (n: number) => String(n).padStart(2, "0");
/** Hora de Galápagos `hours` después de `start` ([año, mes, día, hora]). */
function clock(start: [number, number, number, number], hours: number) {
  const d = new Date(Date.UTC(start[0], start[1] - 1, start[2], start[3]) + Math.round(hours * 60) * 60_000);
  return { time: `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`, day: `${d.getUTCDate()} de ${MONTHS[d.getUTCMonth()]}` };
}

function EventPicker<T extends string>({ value, onChange, options }: { value: T; onChange: (id: T) => void; options: { id: T; label: string }[] }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Elegir tormenta">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          aria-pressed={o.id === value}
          className={cn(
            "rounded-full px-3 py-1.5 text-[0.8em] font-semibold transition",
            o.id === value ? "bg-slate-900 text-white shadow" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Replay({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="rounded-full bg-sky-700 px-3 py-1.5 text-[0.8em] font-semibold text-white shadow hover:bg-sky-800">
      ↻ Repetir
    </button>
  );
}

/* ---------- 1. La isla en corte ---------- */

/** Perfil aproximado sur-norte de Santa Cruz: [km desde la costa, metros]. */
const PROFILE: [number, number][] = [
  [0, 0], [0.4, 4], [1.0, 12], [1.6, 20], [1.66, 46], [2.5, 62], [4, 100], [5.5, 150], [6.5, 195], [7.5, 300], [8.4, 422], [9.5, 560], [10.6, 720], [11.5, 860], [12.4, 760], [13, 700],
];
const RAIN_LEVELS = [
  { id: "poca", label: "Lluvia suave", drops: 6, flow: 0, flood: 0 },
  { id: "fuerte", label: "Lluvia fuerte", drops: 14, flow: 1, flood: 0.25 },
  { id: "aguacero", label: "Aguacero de horas", drops: 26, flow: 2, flood: 1 },
] as const;

export function IslandVisual() {
  const [level, setLevel] = useState<(typeof RAIN_LEVELS)[number]["id"]>("aguacero");
  const L = RAIN_LEVELS.find((r) => r.id === level)!;
  const W = 760, H = 330, base = 290;
  // Eje horizontal en raíz cuadrada: más espacio para la costa y el barrio.
  const x = (km: number) => 20 + Math.sqrt(km / 13) * (W - 40);
  const y = (m: number) => base - (m / 900) * 220;
  const ground = `M0 ${base} ` + PROFILE.map(([k, m]) => `L${x(k)} ${y(m)}`).join(" ") + ` L${W} ${y(700)} L${W} ${H} L0 ${H} Z`;
  const stream = PROFILE.filter(([k]) => k >= 1.6 && k <= 10.6).reverse().map(([k, m]) => `${x(k)},${y(m) + 3}`).join(" ");
  const stations = [
    { name: "Miconia", sub: "422 m", km: 8.4, m: 422, h: 46, left: true },
    { name: "El Manzanillo", sub: "169 m · al oeste", km: 6.0, m: 169, h: 46, left: true },
    { name: "EPMAPASC", sub: "22 m", km: 2.2, m: 55, h: 64, left: false },
    { name: "Charles Darwin", sub: "M0191", km: 0.12, m: 2, h: 92, left: false },
  ];
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Corte de la isla Santa Cruz: la lluvia de la parte alta baja por La Cascada hasta el barrio">
        <defs>
          <linearGradient id="iv-sky" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#e0f2fe" /><stop offset="1" stopColor="#f8fafc" /></linearGradient>
          <linearGradient id="iv-land" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#a3a380" /><stop offset=".18" stopColor="#65a30d" /><stop offset=".6" stopColor="#3f6212" /><stop offset="1" stopColor="#365314" /></linearGradient>
          <clipPath id="iv-cloudzone"><rect x={x(5)} y="0" width={x(13) - x(5)} height={H} /></clipPath>
        </defs>
        <rect width={W} height={H} fill="url(#iv-sky)" />
        <rect x="0" y={base} width={x(0.15)} height={H - base} fill="#38bdf8" opacity=".5" />
        <text x="8" y={base + 30} fontSize="12" fill="#0369a1">Mar</text>
        {/* nubes y lluvia sobre la parte alta */}
        {[6.2, 8.2, 10.4].map((k, i) => (
          <g key={k} opacity={0.55 + L.flow * 0.2}>
            <ellipse cx={x(k)} cy={30 + (i % 2) * 8} rx="62" ry="20" fill={L.flow === 2 ? "#64748b" : "#94a3b8"} />
            <ellipse cx={x(k) + 40} cy={24 + (i % 2) * 8} rx="40" ry="16" fill={L.flow === 2 ? "#475569" : "#a3b1c2"} />
          </g>
        ))}
        <g clipPath="url(#iv-cloudzone)" stroke="#0284c7" strokeWidth="2" strokeLinecap="round">
          {Array.from({ length: L.drops }, (_, i) => {
            const k = 4.5 + ((i * 7.3) % 8);
            const top = 46;
            const bottom = y(PROFILE.reduce((m, [kk, mm]) => (kk <= k ? mm : m), 0)) - 4;
            const dur = 0.7 + ((i * 13) % 5) / 10;
            return (
              <line key={i} x1={x(k)} x2={x(k) - 4} y1={top} y2={top + 12}>
                <animateTransform attributeName="transform" type="translate" from="0 0" to={`-8 ${bottom - top - 12}`} dur={`${dur}s`} begin={`${(i % 7) * 0.13}s`} repeatCount="indefinite" />
              </line>
            );
          })}
        </g>
        <path d={ground} fill="url(#iv-land)" />
        {/* barrio La Cascada, abajo del escarpe */}
        {Array.from({ length: 8 }, (_, i) => {
          const k = 0.45 + i * 0.15;
          return <rect key={i} x={x(k) - 5} y={y(4 + k * 10) - 11} width="10" height="10" fill="#f8fafc" stroke="#475569" strokeWidth="1" />;
        })}
        {/* agua que baja por la quebrada */}
        {L.flow > 0 && (
          <polyline points={stream} fill="none" stroke="#0ea5e9" strokeWidth={2 + L.flow * 2.5} strokeLinecap="round" strokeDasharray="12 8">
            <animate attributeName="stroke-dashoffset" from="40" to="0" dur={`${1.2 / L.flow}s`} repeatCount="indefinite" />
          </polyline>
        )}
        {/* desborde en el barrio */}
        {L.flood > 0 && (
          <rect x={x(0.4)} y={y(20) - 10 * L.flood} width={x(1.6) - x(0.4)} height={10 * L.flood + 10} fill="#0284c7" opacity=".45" rx="3">
            <animate attributeName="opacity" values=".25;.55;.25" dur="2s" repeatCount="indefinite" />
          </rect>
        )}
        <text x={x(1.66) + 4} y={y(46) + 22} fontSize="12" fontWeight="700" fill="#ecfccb">← La Cascada (salto)</text>
        <text x={x(1.0)} y={y(12) + 24} textAnchor="middle" fontSize="12" fontWeight="700" fill="#1f2937">Barrio La Cascada</text>
        {stations.map((s) => (
          <g key={s.name}>
            <title>{`${s.name} · ${s.sub}`}</title>
            <line x1={x(s.km)} x2={x(s.km)} y1={y(s.m)} y2={y(s.m) - s.h} stroke="#0f172a" strokeWidth="1.5" />
            <circle cx={x(s.km)} cy={y(s.m) - s.h - 4} r="6" fill="#facc15" stroke="#0f172a" strokeWidth="1.5" />
            <g textAnchor={s.left ? "end" : "start"} stroke="#f8fafc" strokeWidth="3" paintOrder="stroke">
              <text x={x(s.km) + (s.left ? -10 : 10)} y={y(s.m) - s.h - 8} fontSize="12" fontWeight="700" fill="#0f172a">{s.name}</text>
              <text x={x(s.km) + (s.left ? -10 : 10)} y={y(s.m) - s.h + 6} fontSize="11" fill="#334155">{s.sub}</text>
            </g>
          </g>
        ))}
        <text x={W - 10} y={H - 8} textAnchor="end" fontSize="10" fill="#e2e8f0">Corte sur-norte, altura exagerada</text>
        <text x={x(12)} y={y(860) + 70} textAnchor="middle" fontSize="12" fontWeight="700" fill="#ecfccb">Parte alta</text>
      </svg>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[0.8em]">
        <span className="text-slate-500">Prueba:</span>
        {RAIN_LEVELS.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setLevel(r.id)}
            aria-pressed={r.id === level}
            className={cn("rounded-full px-3 py-1.5 font-semibold transition", r.id === level ? "bg-sky-700 text-white shadow" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100")}
          >
            {r.label}
          </button>
        ))}
      </div>
    </figure>
  );
}

/* ---------- 2. Del pluviómetro al mapa ---------- */

const GAUGES = [
  { id: "mic", name: "Miconia", where: "Bellavista, parte alta · 422 m", net: "Ambient Weather", every: "cada 5 minutos" },
  { id: "man", name: "El Manzanillo", where: "Parte alta · 169 m", net: "Ambient Weather", every: "cada 5 minutos" },
  { id: "epm", name: "EPMAPASC", where: "Puerto Ayora · 22 m", net: "Ambient Weather", every: "cada 5 minutos" },
  { id: "m191", name: "M0191 Charles Darwin", where: "Puerto Ayora", net: "INAMHI", every: "cada 5 minutos y cada hora" },
  { id: "m221", name: "M0221", where: "San Cristóbal", net: "INAMHI", every: "cada 5 minutos y cada hora" },
];

export function DataFlowVisual() {
  const [sel, setSel] = useState("mic");
  const g = GAUGES.find((s) => s.id === sel)!;
  const W = 760, H = 300, sx = 200, cx = 460, ox = 670;
  const gy = (i: number) => 40 + i * 55;
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Los pluviómetros envían su dato al sistema, que calcula el nivel y lo muestra en el mapa">
        {GAUGES.map((s, i) => {
          const path = `M${sx + 20} ${gy(i)} C ${sx + 140} ${gy(i)}, ${cx - 140} ${H / 2}, ${cx - 52} ${H / 2}`;
          return (
            <g key={s.id} className="cursor-pointer" onClick={() => setSel(s.id)}>
              <path d={path} fill="none" stroke={s.id === sel ? "#0284c7" : "#cbd5e1"} strokeWidth={s.id === sel ? 3 : 2} />
              {[0, 1, 2].map((k) => (
                <circle key={k} r="4.5" fill="#0ea5e9">
                  <animateMotion dur="2.4s" begin={`-${k * 0.8 + i * 0.27}s`} repeatCount="indefinite" path={path} />
                </circle>
              ))}
              {/* pluviómetro */}
              <rect x={sx - 6} y={gy(i) - 18} width="26" height="36" rx="5" fill={s.id === sel ? "#0369a1" : "#334155"} />
              <rect x={sx - 2} y={gy(i) - 14} width="18" height="28" rx="3" fill="#e0f2fe" />
              <rect x={sx - 2} y={gy(i) + 2} width="18" height="12" rx="2" fill="#38bdf8">
                <animate attributeName="height" values="2;12;2" dur="3s" begin={`${i * 0.5}s`} repeatCount="indefinite" />
                <animate attributeName="y" values={`${gy(i) + 12};${gy(i) + 2};${gy(i) + 12}`} dur="3s" begin={`${i * 0.5}s`} repeatCount="indefinite" />
              </rect>
              <text x={sx - 16} y={gy(i) + 4} textAnchor="end" fontSize="13" fontWeight={s.id === sel ? 800 : 600} fill="#0f172a">{s.name}</text>
            </g>
          );
        })}
        <path d={`M${cx + 52} ${H / 2} L${ox - 56} ${H / 2}`} stroke="#0284c7" strokeWidth="3" strokeDasharray="8 6">
          <animate attributeName="stroke-dashoffset" from="28" to="0" dur="1s" repeatCount="indefinite" />
        </path>
        <g>
          <rect x={cx - 52} y={H / 2 - 42} width="104" height="84" rx="16" fill="#0f172a" />
          <text x={cx} y={H / 2 - 8} textAnchor="middle" fontSize="16" fontWeight="800" fill="#fff">SATI</text>
          <text x={cx} y={H / 2 + 12} textAnchor="middle" fontSize="11" fill="#cbd5e1">revisa el dato</text>
          <text x={cx} y={H / 2 + 27} textAnchor="middle" fontSize="11" fill="#cbd5e1">y calcula el nivel</text>
        </g>
        <g>
          <rect x={ox - 56} y={H / 2 - 50} width="120" height="100" rx="14" fill="#fff" stroke="#cbd5e1" />
          {["#22c55e", "#facc15", "#f97316", "#dc2626"].map((c, i) => (
            <circle key={c} cx={ox - 30 + i * 22} cy={H / 2 - 18} r="8" fill={c}>
              <animate attributeName="opacity" values="1;.35;1" dur="4s" begin={`${i}s`} repeatCount="indefinite" />
            </circle>
          ))}
          <text x={ox + 4} y={H / 2 + 12} textAnchor="middle" fontSize="12" fontWeight="700" fill="#0f172a">Mapa y nivel</text>
          <text x={ox + 4} y={H / 2 + 28} textAnchor="middle" fontSize="11" fill="#475569">gráficos y reportes</text>
        </g>
      </svg>
      <div className="mx-auto mt-1 max-w-xl rounded-xl bg-white p-3 text-center text-[0.85em] shadow-sm ring-1 ring-slate-200">
        <p className="font-semibold text-slate-900">{g.name}</p>
        <p className="text-slate-600">
          {g.where} · {g.net} · envía su dato {g.every}
        </p>
        <p className="mt-1 text-[0.85em] text-slate-400">Toca un pluviómetro para ver sus datos</p>
      </div>
    </figure>
  );
}

/* ---------- 3. Simulador de niveles ---------- */

type Level = 0 | 1 | 2 | 3;
const LEVELS = [
  { name: "Verde", text: "Normal", color: "#16a34a" },
  { name: "Amarilla", text: "Atentos", color: "#eab308" },
  { name: "Naranja", text: "Prepararse", color: "#f97316" },
  { name: "Roja", text: "Peligro de desborde", color: "#dc2626" },
];
const RATES = [
  { id: "suave", label: "Suave (menos de 10 mm/h)" },
  { id: "moderada", label: "Moderada (10 a 20 mm/h)" },
  { id: "20x2", label: "20 mm/h o más durante 2 h" },
  { id: "20x3", label: "20 mm/h o más durante 3 h" },
  { id: "30x2", label: "30 mm/h o más durante 2 h" },
] as const;

/** Parte alta: como `highLevel` del backend. */
function highLevel(mm3h: number, wet: boolean): Level {
  if (mm3h >= 90 || (wet && mm3h >= 45)) return 3;
  if (mm3h >= 45 || (wet && mm3h >= 15)) return 2;
  if (mm3h >= 25) return 1;
  return 0;
}
/** Puerto Ayora: como `satLevel` del backend (tabla SAT del CGREC). */
function lowLevel(mm: number, rate: (typeof RATES)[number]["id"]): Level {
  const s30x2 = rate === "30x2";
  const s20x3 = rate === "20x3";
  const s20x2 = s30x2 || s20x3 || rate === "20x2";
  if (mm >= 90 && (s30x2 || s20x3)) return 3;
  if (s30x2) return 2;
  if (mm >= 90) return rate === "suave" ? 1 : 2;
  if (mm >= 60) return 2;
  if (s20x2 || mm >= 35) return 1;
  return 0;
}

function Badge({ level, big }: { level: Level; big?: boolean }) {
  const l = LEVELS[level];
  return (
    <span
      className={cn("inline-flex items-center gap-2 rounded-full font-bold text-white shadow transition-colors duration-500", big ? "px-5 py-2.5 text-[1.05em]" : "px-3 py-1 text-[0.8em]")}
      style={{ backgroundColor: l.color }}
    >
      <span className="size-2.5 animate-pulse rounded-full bg-white/90" />
      {l.name} · {l.text}
    </span>
  );
}

function Slider({ label, value, onChange, max, unit, marks }: { label: string; value: number; onChange: (v: number) => void; max: number; unit: string; marks: { at: number; color: string }[] }) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between text-[0.85em] text-slate-600">
        {label}
        <strong className="text-[1.3em] text-slate-900 tabular-nums">
          {value} {unit}
        </strong>
      </span>
      <span className="relative mt-2 block">
        <span className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-slate-200" />
        {marks.map((m) => (
          <span key={m.at} className="absolute top-1/2 h-4 w-1 -translate-y-1/2 rounded" style={{ left: `${(m.at / max) * 100}%`, backgroundColor: m.color }} />
        ))}
        <input type="range" min={0} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="relative w-full accent-sky-700" />
      </span>
    </label>
  );
}

export function LevelSimulator() {
  const [mm3h, setMm3h] = useState(50);
  const [wet, setWet] = useState(false);
  const [mm, setMm] = useState(40);
  const [rate, setRate] = useState<(typeof RATES)[number]["id"]>("moderada");
  const hi = highLevel(mm3h, wet);
  const lo = lowLevel(mm, rate);
  const island = Math.max(hi, lo) as Level;
  const highMarks = wet ? [{ at: 15, color: "#f97316" }, { at: 45, color: "#dc2626" }] : [{ at: 25, color: "#eab308" }, { at: 45, color: "#f97316" }, { at: 90, color: "#dc2626" }];
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold text-slate-900">Parte alta</p>
            <Badge level={hi} />
          </div>
          <Slider label="Lluvia en las últimas 3 horas" value={mm3h} onChange={setMm3h} max={120} unit="mm" marks={highMarks} />
          <label className="flex items-center gap-2 text-[0.85em] text-slate-700">
            <input type="checkbox" checked={wet} onChange={(e) => setWet(e.target.checked)} className="size-4 accent-sky-700" />
            Suelo empapado (más de 80 mm en las 24 h anteriores)
          </label>
        </div>
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold text-slate-900">Puerto Ayora</p>
            <Badge level={lo} />
          </div>
          <Slider label="Lluvia en lo que va de la tormenta" value={mm} onChange={setMm} max={150} unit="mm" marks={[{ at: 35, color: "#eab308" }, { at: 60, color: "#f97316" }, { at: 90, color: "#dc2626" }]} />
          <label className="block text-[0.85em] text-slate-600">
            Cómo está lloviendo
            <select value={rate} onChange={(e) => setRate(e.target.value as typeof rate)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-slate-900">
              {RATES.map((r) => (
                <option key={r.id} value={r.id}>{r.label}</option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3 rounded-xl p-3 transition-colors duration-500" style={{ backgroundColor: `${LEVELS[island].color}1f` }}>
        <span className="font-semibold text-slate-800">Santa Cruz queda en</span>
        <Badge level={island} big />
        <span className="text-[0.8em] text-slate-500">(manda la zona más alta)</span>
      </div>
    </div>
  );
}

/* ---------- 4. La tormenta frente a la curva ---------- */

export function CurveRaceVisual({ active }: { active: boolean }) {
  const [id, setId] = useState<EventId>("30oct");
  const [round, setRound] = useState(0);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <EventPicker value={id} onChange={(v) => { setId(v); setRound((r) => r + 1); }} options={RAIN_EVENTS} />
        <Replay onClick={() => setRound((r) => r + 1)} />
      </div>
      <CurveRace key={`${id}-${round}`} id={id} active={active} />
    </div>
  );
}

const running = (mm: number[]) => mm.reduce<number[]>((a, v) => [...a, a[a.length - 1] + v], [0]);
/** Lo acumulado a las `t` horas, interpolado dentro de cada hora. */
const at = (acc: number[], t: number) => {
  const i = Math.min(acc.length - 2, Math.floor(t));
  return acc[i] + (acc[i + 1] - acc[i]) * (Math.min(t, acc.length - 1) - i);
};
/** La hora en que lo acumulado alcanza cada curva, al cierre de la hora, como en el panel. */
const crossings = (acc: number[], soil: SoilState, start: RainEvent["start"]) =>
  CASCADA_CURVES.flatMap((curve) => {
    const hour = acc.findIndex((mm, h) => h > 0 && mm >= curveMm(curve, h, soil));
    return hour === -1 ? [] : [{ curve, hour, time: clock(start, hour).time }];
  });

/** Las tres curvas a la izquierda y la animación de HEC-RAS a la derecha: el video marca la hora de las dos. */
function CurveRace({ id, active }: { id: EventId; active: boolean }) {
  const ev = RAIN_EVENTS.find((e) => e.id === id)!;
  const [ref, seen] = useSeen<HTMLDivElement>();
  const video = useRef<HTMLVideoElement>(null);
  const n = ev.mm.length;
  const [t, setT] = useState(() => (reducedMotion() ? n : ev.video.from));
  const [paused, setPaused] = useState(true);
  const run = active && seen;
  useEffect(() => {
    const node = video.current;
    if (!run || !node || reducedMotion()) return;
    node.playbackRate = 2;
    node.play().catch(() => {});
  }, [run]);
  useEffect(() => {
    const node = video.current;
    if (paused || !node) return;
    let frame = 0;
    const tick = () => {
      setT(Math.min(ev.video.to, n, ev.video.from + node.currentTime * VIDEO_HOURS_PER_SECOND));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [paused, ev, n]);
  const acc = running(ev.mm);
  const crossed = crossings(acc, ev.soil, ev.start).filter((c) => t >= c.hour);
  const W = 760, H = 440, L = 58, R = 146, T = 14, B = 52, SPAN = 20, ymax = 320;
  const x = (h: number) => L + (h / SPAN) * (W - L - R);
  const y = (mm: number) => H - B - (mm / ymax) * (H - T - B);
  // Las barras de lluvia, debajo del mapa.
  const bx = (h: number) => 46 + (h / SPAN) * 660;
  const by = (mm: number) => 162 - (mm / 60) * 128;
  const line = [...acc.slice(0, Math.floor(t) + 1).map((mm, i) => `${x(i)},${y(mm)}`), `${x(t)},${y(at(acc, t))}`].join(" ");
  return (
    <div ref={ref} className="grid items-center gap-4 lg:grid-cols-[1.15fr_1fr]">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Tormenta del ${ev.label} frente a las tres curvas de La Cascada`}>
        {[0, 50, 100, 150, 200, 250, 300].map((mm) => (
          <g key={mm}>
            <line x1={L} x2={W - R} y1={y(mm)} y2={y(mm)} stroke="#e2e8f0" />
            <text x={L - 8} y={y(mm) + 4} textAnchor="end" fontSize="13" fill="#64748b">{mm}</text>
          </g>
        ))}
        {[0, 4, 8, 12, 16, 20].map((h) => (
          <text key={h} x={x(h)} y={H - B + 19} textAnchor="middle" fontSize="13" fill="#64748b">{clock(ev.start, h).time}</text>
        ))}
        <text x={(L + W - R) / 2} y={H - 10} textAnchor="middle" fontSize="13" fill="#475569">Hora de Galápagos · {ev.soil === "wet" ? "Suelo húmedo" : "Suelo normal"}</text>
        <text x={16} y={(T + H - B) / 2} textAnchor="middle" fontSize="13" fill="#475569" transform={`rotate(-90 16 ${(T + H - B) / 2})`}>Lluvia acumulada en la cuenca (mm)</text>
        {CASCADA_CURVES.map((curve, i) => (
          <g key={curve.key}>
            <polyline points={Array.from({ length: 101 }, (_, k) => Math.max(0.05, k / 5)).map((h) => `${x(h)},${y(curveMm(curve, h, ev.soil))}`).join(" ")} fill="none" stroke={curve.color} strokeWidth="3" />
            <text x={W - R + 6} y={y(curveMm(curve, SPAN, ev.soil)) + 4 + (i === 2 ? -3 : i === 1 ? 1 : 3)} fontSize="12" fontWeight="700" fill={curve.color}>{curve.label}</text>
          </g>
        ))}
        <polyline points={line} fill="none" stroke="#0f172a" strokeWidth="4" strokeLinejoin="round" />
        <circle cx={x(t)} cy={y(at(acc, t))} r="6" fill="#0f172a" />
        {crossed.map(({ curve, hour, time }, i) => (
          <g key={curve.key}>
            <circle cx={x(hour)} cy={y(acc[hour])} r={8 + 5 * crossed.slice(0, i).filter((c) => c.hour === hour).length} fill="none" stroke={curve.color} strokeWidth="3.5" />
            {!crossed.slice(0, i).some((c) => c.hour === hour) && (
              <text x={x(hour) - 16} y={y(acc[hour]) - 4} textAnchor="end" fontSize="15" fontWeight="700" fill="#0f172a" stroke="#fff" strokeWidth="4" paintOrder="stroke">{time}</text>
            )}
          </g>
        ))}
      </svg>
      {/* Del video solo se ve el mapa; debajo, las barras con la misma lluvia de la curva. */}
      <div className="overflow-hidden rounded-xl bg-[#0e1116] shadow-lg">
      <button
        type="button"
        onClick={() => (video.current?.paused ? video.current.play().catch(() => {}) : video.current?.pause())}
        aria-label={paused ? "Reproducir la animación" : "Pausar la animación"}
        className="relative block aspect-[720/478] w-full overflow-hidden"
      >
        <video
          ref={video}
          muted
          playsInline
          preload={run ? "auto" : "none"}
          poster={`${ev.video.src}.jpg`}
          onPlay={() => setPaused(false)}
          onPause={() => setPaused(true)}
          className="absolute inset-x-0 top-0 aspect-[4/5] w-full max-w-none -translate-y-[2.6%]"
        >
          <source src={`${ev.video.src}.mp4`} type="video/mp4" />
        </video>
      </button>
      <svg viewBox="0 0 720 190" className="block w-full" role="img" aria-label="Lluvia de cada hora en la cuenca">
        <text x="14" y="20" fontSize="17" fontWeight="700" fill="#e2e8f0">Lluvia de cada hora (mm)</text>
        {[20, 40, 60].map((mm) => (
          <g key={mm}>
            <line x1="46" x2="706" y1={by(mm)} y2={by(mm)} stroke="#fff" opacity=".12" />
            <text x="38" y={by(mm) + 5} textAnchor="end" fontSize="15" fill="#94a3b8">{mm}</text>
          </g>
        ))}
        {ev.mm.map((mm, i) => (
          <g key={i}>
            <rect x={bx(i) + 2} y={by(mm)} width={bx(1) - bx(0) - 4} height={by(0) - by(mm)} fill="#3a4452" />
            {t > i && <rect x={bx(i) + 2} y={by(mm)} width={(bx(1) - bx(0) - 4) * Math.min(1, t - i)} height={by(0) - by(mm)} fill="#4fc3f7" />}
          </g>
        ))}
        <line x1="46" x2="706" y1={by(0)} y2={by(0)} stroke="#64748b" />
        <line x1={bx(t)} x2={bx(t)} y1="28" y2={by(0)} stroke="#fff" strokeWidth="1.5" />
        {[0, 4, 8, 12, 16, 20].map((h) => (
          <text key={h} x={bx(h)} y="182" textAnchor={h === 20 ? "end" : "middle"} fontSize="15" fill="#cbd5e1">{clock(ev.start, h).time}</text>
        ))}
      </svg>
      </div>
    </div>
  );
}

/* ---------- 5. Suelo normal: los 5 días previos y la tormenta ---------- */

export function NormalSoilVisual({ active }: { active: boolean }) {
  const [round, setRound] = useState(0);
  return (
    <div className="space-y-3">
      <Replay onClick={() => setRound((r) => r + 1)} />
      <NormalSoil key={round} active={active} />
    </div>
  );
}

const OCT30 = RAIN_EVENTS[0];
const BEFORE = running(BEFORE_30OCT);
const STORM = running(OCT30.mm);
const STORM_CROSSES = crossings(STORM, OCT30.soil, OCT30.start);
/** Parte de la animación que ocupan los días previos. */
const BEFORE_SHARE = 0.35;

function NormalSoil({ active }: { active: boolean }) {
  const [ref, seen] = useSeen<HTMLDivElement>();
  const p = useProgress(active && seen, 15_000);
  const days = BEFORE_30OCT.length, hours = OCT30.mm.length;
  const b = Math.min(1, p / BEFORE_SHARE) * days;
  const h = Math.max(0, (p - BEFORE_SHARE) / (1 - BEFORE_SHARE)) * hours;
  const storming = p >= BEFORE_SHARE;
  const now = clock(OCT30.start, storming ? h : b - days);
  const crossed = STORM_CROSSES.filter((c) => h >= c.hour);
  const W = 760, H = 440, L = 58, R = 146, T = 14, base = 310, bars = 400, SPAN = 24, ymax = 320, bmax = 60;
  // Los días previos van más apretados que la tormenta: 5 días a la izquierda y 24 horas a la derecha.
  const M = L + (W - L - R) * 0.4;
  const xb = (t: number) => L + (t / days) * (M - L);
  const xs = (t: number) => M + (t / SPAN) * (W - R - M);
  const y = (mm: number) => base - (mm / ymax) * (base - T);
  const bar = (mm: number) => (mm / bmax) * (bars - base - 22);
  const path = (acc: number[], x: (t: number) => number, t: number) =>
    [...acc.slice(0, Math.floor(t) + 1).map((mm, i) => `${x(i)},${y(mm)}`), `${x(t)},${y(at(acc, t))}`].join(" ");
  return (
    <div ref={ref} className="grid items-start gap-4 lg:grid-cols-[1.6fr_1fr]">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="30 de octubre: lluvia de los 5 días previos y tormenta frente a las tres curvas de suelo normal">
        <rect x={L} y={T} width={M - L} height={bars - T} fill="#e0f2fe" opacity=".6" />
        {[0, 50, 100, 150, 200, 250, 300].map((mm) => (
          <g key={mm}>
            <line x1={L} x2={W - R} y1={y(mm)} y2={y(mm)} stroke="#e2e8f0" />
            <text x={L - 8} y={y(mm) + 4} textAnchor="end" fontSize="12" fill="#64748b">{mm}</text>
          </g>
        ))}
        <line x1={L} x2={W - R} y1={bars} y2={bars} stroke="#94a3b8" />
        <line x1={M} x2={M} y1={T} y2={bars} stroke="#475569" strokeWidth="1.5" />
        {[1, 2, 3, 4].map((d) => (
          <text key={d} x={xb(d * 24)} y={bars + 17} textAnchor="middle" fontSize="12" fill="#64748b">{25 + d} oct</text>
        ))}
        {[0, 6, 12, 18, 24].map((t) => (
          <text key={t} x={xs(t)} y={bars + 17} textAnchor="middle" fontSize="12" fill="#64748b">{clock(OCT30.start, t).time}</text>
        ))}
        <text x={(L + M) / 2} y={bars + 35} textAnchor="middle" fontSize="13" fontWeight="700" fill="#0369a1">5 días previos</text>
        <text x={(M + W - R) / 2} y={bars + 35} textAnchor="middle" fontSize="13" fontWeight="700" fill="#334155">Tormenta del 30 de octubre</text>
        <text x={16} y={(T + base) / 2} textAnchor="middle" fontSize="12" fill="#475569" transform={`rotate(-90 16 ${(T + base) / 2})`}>Lluvia acumulada (mm)</text>
        <text x={L - 8} y={bars - 32} textAnchor="end" fontSize="11" fill="#64748b">Cada</text>
        <text x={L - 8} y={bars - 19} textAnchor="end" fontSize="11" fill="#64748b">hora</text>
        {BEFORE_30OCT.map((mm, i) => mm > 0 && b >= i + 1 && <rect key={i} x={xb(i)} y={bars - bar(mm)} width={(M - L) / days} height={bar(mm)} fill="#0284c7" />)}
        {OCT30.mm.map((mm, i) => {
          const part = Math.max(0, Math.min(1, h - i));
          return part > 0 && <rect key={i} x={xs(i) + 1} y={bars - bar(mm * part)} width={xs(1) - xs(0) - 2} height={bar(mm * part)} fill="#334155" />;
        })}
        {CASCADA_CURVES.map((curve) => (
          <g key={curve.key} opacity={storming ? 1 : 0.35} style={{ transition: "opacity .6s" }}>
            <polyline points={Array.from({ length: 121 }, (_, i) => Math.max(0.05, i / 5)).map((t) => `${xs(t)},${y(curveMm(curve, t))}`).join(" ")} fill="none" stroke={curve.color} strokeWidth="3" />
            <text x={W - R + 6} y={y(curveMm(curve, SPAN)) + 4} fontSize="12" fontWeight="700" fill={curve.color}>{curve.label}</text>
          </g>
        ))}
        <polyline points={path(BEFORE, xb, b)} fill="none" stroke="#0284c7" strokeWidth="3.5" strokeLinejoin="round" />
        {storming ? (
          <text x={M - 8} y={y(BEFORE[days]) - 10} textAnchor="end" fontSize="15" fontWeight="700" fill="#0369a1">{Math.round(BEFORE[days])} mm</text>
        ) : (
          <circle cx={xb(b)} cy={y(at(BEFORE, b))} r="6" fill="#0284c7" />
        )}
        {storming && (
          <>
            <polyline points={path(STORM, xs, h)} fill="none" stroke="#0f172a" strokeWidth="4" strokeLinejoin="round" />
            <circle cx={xs(h)} cy={y(at(STORM, h))} r="6" fill="#0f172a" />
          </>
        )}
        {crossed.map(({ curve, hour, time }) => (
          <g key={curve.key}>
            <circle cx={xs(hour)} cy={y(STORM[hour])} r="8" fill="#fff" stroke={curve.color} strokeWidth="3.5" />
            <text x={xs(hour) - 13} y={y(STORM[hour]) - 3} textAnchor="end" fontSize="14" fontWeight="700" fill="#0f172a" stroke="#fff" strokeWidth="4" paintOrder="stroke">{time}</text>
          </g>
        ))}
      </svg>
      <div className="space-y-3 text-[0.85em]">
        <div className="rounded-xl bg-slate-900 p-4 text-white">
          <p className="text-slate-300">{now.day}</p>
          <p className="text-[2.2em] leading-none font-bold tabular-nums">{now.time}</p>
          <p className="mt-3 flex justify-between gap-2"><span className="text-slate-300">5 días previos</span><strong className="tabular-nums">{Math.round(at(BEFORE, b))} mm</strong></p>
          <p className="mt-1 flex justify-between gap-2"><span className="text-slate-300">Tormenta</span><strong className="tabular-nums">{Math.round(at(STORM, h))} mm</strong></p>
        </div>
        <p className="rounded-xl bg-white p-4 text-slate-700 ring-1 ring-slate-200">
          {storming ? <><strong>Suelo normal:</strong> cayeron entre 36 y 53 mm en los 5 días previos.</> : "Primero se suma la lluvia de los 5 días previos: dice cuán mojado está el suelo."}
        </p>
        {crossed.length > 0 && (
          <ul className="animate-[fadein_.4s_ease-out] space-y-1 rounded-xl border-2 border-red-500 bg-red-50 p-4 text-red-900">
            {crossed.map(({ curve, time }) => (
              <li key={curve.key} className="flex items-center gap-2">
                <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: curve.color }} />
                {curve.label}
                <strong className="ml-auto tabular-nums">{time}</strong>
              </li>
            ))}
          </ul>
        )}
        <p className="text-[0.85em] text-slate-500">Lluvia promedio de la cuenca, hora de Galápagos. Las curvas se ajustaron con esta tormenta.</p>
      </div>
    </div>
  );
}

/* ---------- 6. El modelo: caudal en La Cascada ---------- */

type ModelEventId = keyof typeof MODEL_FLOW;
const MODEL_EVENTS: { id: ModelEventId; label: string }[] = [...RAIN_EVENTS.map(({ id, label }) => ({ id, label })), { id: "22dic", label: "22 de diciembre" }];

export function ModelFlowVisual({ active }: { active: boolean }) {
  const [id, setId] = useState<ModelEventId>("30oct");
  const [round, setRound] = useState(0);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <EventPicker value={id} onChange={(v) => { setId(v); setRound((r) => r + 1); }} options={MODEL_EVENTS} />
        <Replay onClick={() => setRound((r) => r + 1)} />
      </div>
      <ModelFlow key={`${id}-${round}`} id={id} active={active} />
    </div>
  );
}

function Stage({ on, children }: { on: boolean; children: ReactNode }) {
  return <span className={cn("rounded-full px-3 py-1.5 font-semibold transition-all duration-500", on ? "bg-sky-700 text-white shadow" : "bg-slate-100 text-slate-400")}>{children}</span>;
}

function ModelFlow({ id, active }: { id: ModelEventId; active: boolean }) {
  const q = MODEL_FLOW[id];
  const n = q.length - 1;
  const [ref, seen] = useSeen<HTMLDivElement>();
  const p = useProgress(active && seen, Math.max(5000, n * 110));
  const t = p * n;
  const qAt = (s: number) => {
    const i = Math.min(n - 1, Math.floor(s));
    return q[i] + (q[i + 1] - q[i]) * (s - i);
  };
  const crossIdx = q.findIndex((v) => v >= MODEL_OVERFLOW);
  const cross = crossIdx > 0 ? crossIdx - 1 + (MODEL_OVERFLOW - q[crossIdx - 1]) / (q[crossIdx] - q[crossIdx - 1]) : null;
  const crossed = cross !== null && t >= cross;
  const peak = Math.max(...q);
  const W = 760, H = 340, L = 58, R = 20, T = 20, B = 48;
  const ymax = 320;
  const x = (i: number) => L + (i / n) * (W - L - R);
  const y = (v: number) => H - B - (v / ymax) * (H - T - B);
  const pts = q.map((v, i) => [i, v] as const).filter(([i]) => i <= t).map(([i, v]) => `${x(i)},${y(v)}`);
  pts.push(`${x(t)},${y(qAt(t))}`);
  const hours = Array.from({ length: Math.floor(n / 8) + 1 }, (_, i) => i * 8);
  return (
    <div ref={ref} className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-[0.8em]">
        <Stage on={p > 0}>Lluvia de las estaciones</Stage>
        <span className="text-slate-400">→</span>
        <Stage on={p > 0.15}>Agua en La Cascada · HEC-HMS</Stage>
        <span className="text-slate-400">→</span>
        <Stage on={crossed}>Agua en las calles · HEC-RAS</Stage>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[1.6fr_1fr]">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Agua que baja por La Cascada según el modelo">
          {[0, 50, 100, 150, 200, 250, 300].map((v) => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#e2e8f0" />
              <text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize="12" fill="#64748b">{v}</text>
            </g>
          ))}
          {hours.map((i) => (
            <text key={i} x={x(i)} y={H - B + 18} textAnchor="middle" fontSize="12" fill="#64748b">{i / 4} h</text>
          ))}
          <text x={(L + W - R) / 2} y={H - 8} textAnchor="middle" fontSize="12" fill="#475569">Horas desde que La Cascada empieza a crecer</text>
          <text x={16} y={(T + H - B) / 2} textAnchor="middle" fontSize="12" fill="#475569" transform={`rotate(-90 16 ${(T + H - B) / 2})`}>Agua en La Cascada (m³/s)</text>
          <rect x={L} y={y(ymax)} width={W - L - R} height={y(MODEL_OVERFLOW) - y(ymax)} fill="#fee2e2" opacity=".55" />
          <line x1={L} x2={W - R} y1={y(MODEL_OVERFLOW)} y2={y(MODEL_OVERFLOW)} stroke="#dc2626" strokeWidth="2.5" strokeDasharray="8 6" />
          <text x={L + 8} y={y(MODEL_OVERFLOW) - 8} fontSize="12" fontWeight="700" fill="#dc2626">Desde aquí se desborda (~{MODEL_OVERFLOW} m³/s)</text>
          <polygon points={`${x(0)},${y(0)} ${pts.join(" ")} ${x(t)},${y(0)}`} fill="#0ea5e9" opacity=".18" />
          <polyline points={pts.join(" ")} fill="none" stroke="#0284c7" strokeWidth="4" strokeLinejoin="round" />
          <circle cx={x(t)} cy={y(qAt(t))} r="6" fill="#0284c7" />
          {crossed && cross !== null && (
            <g>
              <circle cx={x(cross)} cy={y(MODEL_OVERFLOW)} r="10" fill="none" stroke="#dc2626" strokeWidth="3">
                <animate attributeName="r" values="10;22;10" dur="1.4s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="1;.3;1" dur="1.4s" repeatCount="indefinite" />
              </circle>
              <circle cx={x(cross)} cy={y(MODEL_OVERFLOW)} r="6" fill="#dc2626" />
            </g>
          )}
        </svg>
        <div className="space-y-3 text-[0.85em]">
          <div className="rounded-xl bg-slate-900 p-4 text-white">
            <p className="text-slate-300">Agua que baja por La Cascada</p>
            <p className="text-[2.2em] leading-none font-bold tabular-nums">{Math.round(qAt(t))} m³/s</p>
          </div>
          {crossed ? (
            <div className="animate-[fadein_.4s_ease-out] rounded-xl border-2 border-red-500 bg-red-50 p-4 text-red-900">
              <p className="text-[1.15em] font-bold">¡Pasó la línea roja!</p>
              <p className="mt-1">Con este modelo, aquí La Cascada se desborda hacia el barrio.</p>
            </div>
          ) : p >= 1 ? (
            <div className="animate-[fadein_.4s_ease-out] rounded-xl border-2 border-emerald-500 bg-emerald-50 p-4 text-emerald-900">
              <p className="text-[1.15em] font-bold">Llegó a {peak} m³/s</p>
              <p className="mt-1">No alcanza la línea roja: con este modelo, no se desborda. Ese día, de verdad, no se inundó.</p>
            </div>
          ) : (
            <p className="rounded-xl bg-white p-4 text-slate-600 ring-1 ring-slate-200">El modelo convierte la lluvia en el agua que llega a La Cascada.</p>
          )}
          {p >= 1 && <p className="text-[0.9em] text-slate-500">Primeros resultados: el modelo todavía adelanta la hora del desborde; lo seguimos ajustando.</p>}
        </div>
      </div>
    </div>
  );
}
