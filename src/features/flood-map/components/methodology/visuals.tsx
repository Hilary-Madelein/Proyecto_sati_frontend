"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { CASCADA_CURVES, curveMm, type SoilState } from "../../galapagos-report";
import { DESIGN_STORMS, MODEL_CURVE, MODEL_FLOW, MODEL_OVERFLOW, RAIN_EVENTS, VIDEO_HOURS_PER_SECOND, type EventId, type RainEvent } from "./methodology-data";

/* ---------- Utilidades de animación ---------- */

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Avance de 0 a 1 en `ms` milisegundos mientras `run` es verdadero (sin animación si el usuario la redujo). */
export function useProgress(run: boolean, ms: number) {
  const [p, setP] = useState(() => (reducedMotion() ? 1 : 0));
  useEffect(() => {
    if (!run || reducedMotion()) return;
    let frame = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      // El primer cuadro puede traer una hora anterior a `t0`: sin el mínimo, el avance saldría negativo.
      const v = Math.min(1, Math.max(0, (now - t0) / ms));
      setP(v);
      if (v < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [run, ms]);
  return p;
}

/** Verdadero desde que el elemento se ve en pantalla (para que la animación arranque al llegar a él). */
export function useSeen<T extends Element>() {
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
export function clock(start: [number, number, number, number], hours: number) {
  const d = new Date(Date.UTC(start[0], start[1] - 1, start[2], start[3]) + Math.round(hours * 60) * 60_000);
  return { time: `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`, day: `${d.getUTCDate()} de ${MONTHS[d.getUTCMonth()]}` };
}

function EventPicker({ value, onChange, options }: { value: EventId; onChange: (id: EventId) => void; options: { id: EventId; label: string }[] }) {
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

export function Replay({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="shrink-0 rounded-full bg-sky-700 px-3 py-1.5 text-[0.8em] whitespace-nowrap font-semibold text-white shadow hover:bg-sky-800">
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

export const running = (mm: number[]) => mm.reduce<number[]>((a, v) => [...a, a[a.length - 1] + v], [0]);
/** Lo acumulado a las `t` horas, interpolado dentro de cada hora. */
export const at = (acc: number[], t: number) => {
  const i = Math.min(acc.length - 2, Math.floor(t));
  return acc[i] + (acc[i + 1] - acc[i]) * (Math.min(t, acc.length - 1) - i);
};
/** La hora en que lo acumulado alcanza cada curva, al cierre de la hora, como en el panel. */
export const crossings = (acc: number[], soil: SoilState, start: RainEvent["start"]) =>
  CASCADA_CURVES.flatMap((curve) => {
    const hour = acc.findIndex((mm, h) => h > 0 && mm >= curveMm(curve, h, soil));
    return hour === -1 ? [] : [{ curve, hour, time: clock(start, hour).time }];
  });

/** El mapa de la animación de HEC-RAS (sin los gráficos que trae debajo); avisa en qué hora de la tormenta va. */
function StormMap({ ev, run, onHour }: { ev: RainEvent; run: boolean; onHour: (hour: number) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [paused, setPaused] = useState(true);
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
      onHour(Math.min(ev.video.to, ev.video.from + node.currentTime * VIDEO_HOURS_PER_SECOND));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [paused, ev, onHour]);
  return (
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
  );
}

/** Las tres curvas a la izquierda y la animación de HEC-RAS a la derecha: el video marca la hora de las dos. */
function CurveRace({ id, active }: { id: EventId; active: boolean }) {
  const ev = RAIN_EVENTS.find((e) => e.id === id)!;
  const [ref, seen] = useSeen<HTMLDivElement>();
  const n = ev.mm.length;
  const [hour, setHour] = useState(() => (reducedMotion() ? ev.video.to : ev.video.from));
  const t = Math.min(n, hour);
  const run = active && seen;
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
      <StormMap ev={ev} run={run} onHour={setHour} />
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

/* ---------- 2. Metodología de simulación ---------- */

export function SimulationVisual({ active }: { active: boolean }) {
  const [id, setId] = useState<EventId>("30oct");
  const [round, setRound] = useState(0);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <EventPicker value={id} onChange={setId} options={RAIN_EVENTS} />
        <Replay onClick={() => setRound((r) => r + 1)} />
      </div>
      <Simulation key={`${id}-${round}`} id={id} active={active} />
    </div>
  );
}

function ModelCard({ step, name, tool, children }: { step: number; name: string; tool: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border-2 border-sky-700 bg-white p-4 shadow-sm">
      <p className="text-[0.75em] font-semibold text-sky-700">{step} · {tool}</p>
      <p className="text-[1.1em] leading-tight font-bold text-slate-900">{name}</p>
      <p className="mt-1 text-[0.85em] text-slate-600">{children}</p>
    </div>
  );
}

/** Del modelo hidrológico sale el caudal; con él, el modelo hidráulico inunda el barrio. Las dos salidas van a la misma hora. */
function Simulation({ id, active }: { id: EventId; active: boolean }) {
  const ev = RAIN_EVENTS.find((e) => e.id === id)!;
  const flows = MODEL_FLOW[id];
  const [ref, seen] = useSeen<HTMLDivElement>();
  const [t, setT] = useState(() => (reducedMotion() ? ev.video.to : ev.video.from));
  const last = (flows.length - 1) / 4;
  const h = Math.min(last, t);
  const W = 560, H = 236, L = 50, R = 12, T = 12, B = 30, ymax = 320;
  const x = (hour: number) => L + (hour / last) * (W - L - R);
  const y = (flow: number) => H - B - (flow / ymax) * (H - T - B);
  const line = (upTo: number) => [...flows.slice(0, Math.floor(upTo * 4) + 1).map((flow, i) => `${x(i / 4)},${y(flow)}`), `${x(upTo)},${y(at(flows, upTo * 4))}`].join(" ");
  const arrow = <span aria-hidden className="hidden text-[2em] leading-none text-sky-700 lg:block">→</span>;
  return (
    <div ref={ref} className="grid items-center gap-x-4 gap-y-2 lg:grid-cols-[1fr_auto_1.15fr]">
      <ModelCard step={1} tool="HEC-HMS" name="Modelo hidrológico">Convierte la lluvia en el caudal que se genera aguas arriba.</ModelCard>
      {arrow}
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Caudal del ${ev.label} según el modelo hidrológico`}>
        {[0, 100, 200, 300].map((flow) => (
          <g key={flow}>
            <line x1={L} x2={W - R} y1={y(flow)} y2={y(flow)} stroke="#e2e8f0" />
            <text x={L - 6} y={y(flow) + 4} textAnchor="end" fontSize="13" fill="#64748b">{flow}</text>
          </g>
        ))}
        {[0, 4, 8, 12, 16].filter((hour) => hour < last).map((hour) => (
          <text key={hour} x={x(hour)} y={H - 10} textAnchor="middle" fontSize="13" fill="#64748b">{clock(ev.start, hour).time}</text>
        ))}
        <text x={13} y={(T + H - B) / 2} textAnchor="middle" fontSize="13" fill="#475569" transform={`rotate(-90 13 ${(T + H - B) / 2})`}>Caudal (m³/s)</text>
        <line x1={L} x2={W - R} y1={y(MODEL_OVERFLOW)} y2={y(MODEL_OVERFLOW)} stroke="#dc2626" strokeWidth="2" strokeDasharray="7 5" />
        <text x={L + 6} y={y(MODEL_OVERFLOW) - 6} fontSize="13" fontWeight="700" fill="#dc2626">Desborde: ~{MODEL_OVERFLOW} m³/s</text>
        <polyline points={line(last)} fill="none" stroke="#bae6fd" strokeWidth="3" />
        <polygon points={`${x(0)},${y(0)} ${line(h)} ${x(h)},${y(0)}`} fill="#0ea5e9" opacity=".18" />
        <polyline points={line(h)} fill="none" stroke="#0284c7" strokeWidth="4" strokeLinejoin="round" />
        <circle cx={x(h)} cy={y(at(flows, h * 4))} r="6" fill={at(flows, h * 4) >= MODEL_OVERFLOW ? "#dc2626" : "#0284c7"} />
        <text x={W - R} y={T + 12} textAnchor="end" fontSize="20" fontWeight="700" fill={at(flows, h * 4) >= MODEL_OVERFLOW ? "#dc2626" : "#0284c7"}>{Math.round(at(flows, h * 4))} m³/s</text>
      </svg>
      <p className="text-center text-[0.9em] font-semibold text-sky-700 lg:col-start-1"><span aria-hidden>↓</span> Caudal</p>
      <div className="lg:col-start-1">
        <ModelCard step={2} tool="HEC-RAS" name="Modelo hidráulico">Con ese caudal simula la inundación en el barrio La Cascada.</ModelCard>
      </div>
      {arrow}
      <div className="w-full overflow-hidden rounded-xl bg-slate-950 shadow-lg lg:max-w-[24rem] lg:justify-self-center">
        <StormMap ev={ev} run={active && seen} onHour={setT} />
      </div>
    </div>
  );
}

/* ---------- 3. Metodología de alerta ---------- */

export function AlertMethodVisual({ active }: { active: boolean }) {
  const [round, setRound] = useState(0);
  return <AlertMethod key={round} active={active} onReplay={() => setRound((r) => r + 1)} />;
}

/** Interpola en pares ordenados [x, y] que parten de [0, 0]. */
function lookup(pairs: [number, number][], value: number) {
  let [x0, y0] = [0, 0];
  for (const [x1, y1] of pairs) {
    if (value <= x1) return y0 + ((y1 - y0) * (value - x0)) / (x1 - x0);
    [x0, y0] = [x1, y1];
  }
  return y0;
}
/** De cada duración, la precipitación con que el modelo llega al caudal de desborde. */
const OVERFLOW_STORMS = DESIGN_STORMS.map(({ d, runs }) => ({ d, runs, p: lookup(runs.map(([p, q]) => [q, p]), MODEL_OVERFLOW) }));

/**
 * Tormenta por tormenta, la lluvia sube hasta que el caudal llega al de desborde; los puntos forman la curva.
 * Al elegir una duración o mover la lluvia, se prueba esa tormenta contra la curva ya trazada.
 */
function AlertMethod({ active, onReplay }: { active: boolean; onReplay: () => void }) {
  const [trial, setTrial] = useState<{ index: number; p: number } | null>(null);
  const [ref, seen] = useSeen<HTMLDivElement>();
  const count = OVERFLOW_STORMS.length;
  // Un turno por tormenta y uno más para trazar la curva.
  const demo = useProgress(active && seen, (count + 1) * 2300) * (count + 1);
  const turn = trial ? count + 1 : demo;
  const index = trial?.index ?? Math.min(count - 1, Math.floor(turn));
  const storm = OVERFLOW_STORMS[index];
  // Cada lluvia sube en el 70 % de su turno y se queda quieta el resto.
  const p = trial?.p ?? storm.p * Math.min(1, (turn - index) / 0.7);
  const q = lookup(storm.runs, p);
  const done = trial ? q >= MODEL_OVERFLOW : p >= storm.p;
  const drawn = Math.max(0, turn - count);
  const W = 760, H = 400, L = 62, R = 24, T = 16, B = 50, pmax = 200, dmax = 25;
  const x = (d: number) => L + (d / dmax) * (W - L - R);
  const y = (mm: number) => H - B - (mm / pmax) * (H - T - B);
  const curve = Array.from({ length: 121 }, (_, i) => 0.25 + (i / 120) * 24.5).filter((d) => d <= 0.25 + drawn * 24.5);
  const values = [
    { symbol: "d", name: "Duración", value: `${storm.d} h` },
    { symbol: "P", name: "Precipitación total", value: `${Math.round(p)} mm` },
    { symbol: "Q", name: "Caudal", value: `${Math.round(q)} m³/s` },
  ];
  return (
    <div ref={ref} className="grid items-center gap-4 lg:grid-cols-[1.45fr_1fr]">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Precipitación total con que cada duración llega al caudal de desborde: ${OVERFLOW_STORMS.map((s) => `${s.d} h, ${Math.round(s.p)} mm`).join("; ")}`}>
        {[0, 50, 100, 150, 200].map((mm) => (
          <g key={mm}>
            <line x1={L} x2={W - R} y1={y(mm)} y2={y(mm)} stroke="#e2e8f0" />
            <text x={L - 8} y={y(mm) + 4} textAnchor="end" fontSize="13" fill="#64748b">{mm}</text>
          </g>
        ))}
        {OVERFLOW_STORMS.map(({ d }) => (
          <text key={d} x={x(d)} y={H - B + 19} textAnchor="middle" fontSize="13" fill="#64748b">{d} h</text>
        ))}
        <text x={(L + W - R) / 2} y={H - 8} textAnchor="middle" fontSize="14" fill="#475569">Duración, d</text>
        <text x={17} y={(T + H - B) / 2} textAnchor="middle" fontSize="14" fill="#475569" transform={`rotate(-90 17 ${(T + H - B) / 2})`}>Precipitación total, P (mm)</text>
        {curve.length > 1 && <polyline points={curve.map((d) => `${x(d)},${y(MODEL_CURVE.a * d ** MODEL_CURVE.b)}`).join(" ")} fill="none" stroke="#dc2626" strokeWidth="4" strokeLinejoin="round" />}
        {drawn >= 1 && <text x={x(15.5)} y={y(MODEL_CURVE.a * 15.5 ** MODEL_CURVE.b) - 16} textAnchor="middle" fontSize="15" fontWeight="700" fill="#dc2626">Q = ~{MODEL_OVERFLOW} m³/s</text>}
        {OVERFLOW_STORMS.slice(0, trial ? count : index + 1).map((s, i) => {
          const full = Boolean(trial) || i < index || done;
          const mm = full ? s.p : p;
          return (
            <g key={s.d}>
              <line x1={x(s.d)} x2={x(s.d)} y1={y(0)} y2={y(mm)} stroke={full ? "#93c5fd" : "#0284c7"} strokeWidth="5" />
              <circle cx={x(s.d)} cy={y(mm)} r="7" fill={full ? "#dc2626" : "#0284c7"} stroke="#fff" strokeWidth="2" />
              {full && <text x={x(s.d) + 9} y={y(mm) + 20} fontSize={s.d === 1 ? 12 : 14} fontWeight="700" fill="#0f172a" stroke="#fff" strokeWidth="4" paintOrder="stroke" textAnchor={s.d > 20 ? "end" : "start"} dx={s.d > 20 ? -20 : s.d === 1 ? -5 : 0}>{Math.round(s.p)} mm</text>}
            </g>
          );
        })}
        {trial && (
          <g>
            <line x1={x(storm.d)} x2={x(storm.d)} y1={y(0)} y2={y(p)} stroke={done ? "#dc2626" : "#0284c7"} strokeWidth="8" />
            <circle cx={x(storm.d)} cy={y(p)} r="12" fill={done ? "#dc2626" : "#0284c7"} stroke="#fff" strokeWidth="3" />
          </g>
        )}
      </svg>
      <div className="space-y-3 text-[0.85em]">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Duración de la tormenta">
          <span className="text-slate-600">Prueba d:</span>
          {OVERFLOW_STORMS.map(({ d }, i) => (
            <button
              key={d}
              type="button"
              onClick={() => setTrial({ index: i, p: Math.round(p) })}
              aria-pressed={trial?.index === i}
              className={cn("rounded-full px-3 py-1 text-[0.9em] font-semibold transition", trial?.index === i ? "bg-slate-900 text-white shadow" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100")}
            >
              {d} h
            </button>
          ))}
        </div>
        <label className="block text-slate-600">
          Mueve P
          <input type="range" min={0} max={200} value={Math.round(p)} onChange={(e) => setTrial({ index, p: Number(e.target.value) })} onKeyDown={(e) => e.stopPropagation()} className="mt-1 w-full accent-sky-700" />
        </label>
        <div className="rounded-xl bg-slate-900 p-4 text-white">
          {values.map(({ symbol, name, value }) => (
            <p key={symbol} className="flex items-baseline gap-2 py-1">
              <strong className="w-6 text-sky-300">{symbol}</strong>
              <span className="text-slate-300">{name}</span>
              <strong className="ml-auto text-[1.4em] leading-none tabular-nums">{value}</strong>
            </p>
          ))}
          <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-700">
            <div className="h-full rounded-full" style={{ width: `${Math.min(100, (q / MODEL_OVERFLOW) * 100)}%`, backgroundColor: done ? "#ef4444" : "#38bdf8" }} />
          </div>
          <p className="mt-1 flex justify-between text-[0.8em] text-slate-300">
            <strong className={done ? "text-red-400" : "text-sky-300"}>{done ? "Se desborda" : "No se desborda"}</strong>
            Desborde: ~{MODEL_OVERFLOW} m³/s
          </p>
        </div>
        <div className="flex items-start gap-3">
          <Replay onClick={onReplay} />
          <p className="text-[0.75em] text-slate-500">Modelo hidrológico con suelo normal. Después, la curva se ajusta con el desborde observado el 30 de octubre.</p>
        </div>
      </div>
    </div>
  );
}
