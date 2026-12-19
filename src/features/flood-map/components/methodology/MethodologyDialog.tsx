"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { IconTile } from "@/components/ui/IconTile";
import { ChevronDownIcon, CloseIcon, CloudRainIcon, MaximizeIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { criticalMm } from "../../galapagos-report";

interface MethodologyDialogProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Ventana para el público: cómo funciona la alerta de lluvia de Galápagos, en diapositivas
 * cortas. Se lee hacia abajo o, con «Ver como presentación», una a una en pantalla completa
 * (flechas, espacio o los botones; Esc sale). Las cifras son las del backend
 * (`santa-cruz-alert.ts`, `galapagos-rain.ts`): si cambian allá, cambiarlas aquí. La curva
 * es `criticalMm`, la misma de los gráficos de las estaciones. Videos en public/videos/galapagos.
 */
export function MethodologyDialog({ open, onClose }: MethodologyDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(event) => event.target === ref.current && onClose()}
      aria-labelledby="methodology-title"
      className="m-auto h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-5xl flex-col overflow-hidden rounded-2xl bg-slate-50 p-0 shadow-2xl ring-1 ring-slate-900/10 backdrop:bg-slate-950/60 backdrop:backdrop-blur-[2px] open:flex"
    >
      {open && <Content onClose={onClose} />}
    </dialog>
  );
}

function Content({ onClose }: { onClose: () => void }) {
  const [presenting, setPresenting] = useState(false);

  return (
    <>
      <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6 sm:py-4">
        <IconTile className="bg-sky-700 text-white shadow-sm shadow-sky-700/30">
          <CloudRainIcon className="size-4.5" />
        </IconTile>
        <div className="min-w-0 flex-1">
          <h2 id="methodology-title" className="text-sm font-semibold text-slate-900 sm:text-lg">
            Cómo funciona la alerta de lluvia en Galápagos
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setPresenting(true)}
          className="flex shrink-0 items-center gap-2 rounded-lg bg-sky-700 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:text-sm"
        >
          <MaximizeIcon className="size-4" />
          <span className="max-sm:hidden">Ver como presentación</span>
          <span className="sm:hidden">Presentar</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="-mr-1 grid size-9 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          <CloseIcon className="size-4" />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-8">
          {SLIDES.map((slide, i) => (
            <article key={slide.title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
              <SlideBody slide={slide} index={i} big={false} active />
            </article>
          ))}
        </div>
      </div>

      {presenting && <Presentation onExit={() => setPresenting(false)} />}
    </>
  );
}

/* ---------- Presentación ---------- */

function Presentation({ onExit }: { onExit: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const last = SLIDES.length - 1;
  const go = useCallback((step: number) => setIndex((i) => Math.min(last, Math.max(0, i + step))), [last]);

  // Pantalla completa al entrar; si el navegador sale de ella (Esc), se vuelve a la lectura.
  useEffect(() => {
    const node = ref.current;
    node?.requestFullscreen?.().catch(() => {});
    const onChange = () => !document.fullscreenElement && onExit();
    document.addEventListener("fullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, [onExit]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (["ArrowRight", "PageDown", " "].includes(event.key)) go(1);
      else if (["ArrowLeft", "PageUp"].includes(event.key)) go(-1);
      else if (event.key === "Home") setIndex(0);
      else if (event.key === "End") setIndex(last);
      else if (event.key === "Escape") onExit();
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, last, onExit]);

  return (
    <div ref={ref} className="fixed inset-0 z-50 flex flex-col bg-gradient-to-br from-slate-50 to-sky-50" role="region" aria-roledescription="presentación">
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-6 py-8 sm:px-16">
        <div key={index} className="w-full max-w-6xl animate-[fadein_.35s_ease-out]">
          <SlideBody slide={SLIDES[index]} index={index} big active />
        </div>
      </div>
      <footer className="flex items-center gap-3 border-t border-slate-200/70 bg-white/70 px-4 py-2.5 backdrop-blur sm:px-8">
        <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase max-sm:hidden">SATI · Alerta de lluvia en Galápagos</span>
        <div className="mx-auto flex items-center gap-1.5 sm:mx-0 sm:ml-auto">
          {SLIDES.map((slide, i) => (
            <button
              key={slide.title}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Ir a la diapositiva ${i + 1}`}
              className={cn("h-2 rounded-full transition-all", i === index ? "w-6 bg-sky-700" : "w-2 bg-slate-300 hover:bg-slate-400")}
            />
          ))}
        </div>
        <span className="text-sm text-slate-500 tabular-nums">
          {index + 1} / {SLIDES.length}
        </span>
        <NavButton label="Anterior" onClick={() => go(-1)} disabled={index === 0} rotate="rotate-90" />
        <NavButton label="Siguiente" onClick={() => go(1)} disabled={index === last} rotate="-rotate-90" />
        <button type="button" onClick={onExit} aria-label="Salir de la presentación" className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-200/60 hover:text-slate-800">
          <CloseIcon className="size-4" />
        </button>
      </footer>
      <style>{`@keyframes fadein{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}`}</style>
    </div>
  );
}

function NavButton({ label, onClick, disabled, rotate }: { label: string; onClick: () => void; disabled: boolean; rotate: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="grid size-9 place-items-center rounded-lg bg-white text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-35"
    >
      <ChevronDownIcon className={cn("size-4", rotate)} />
    </button>
  );
}

/* ---------- Diapositivas ---------- */

interface Slide {
  kicker: string;
  title: string;
  /** Contenido; `big` = en presentación (letra más grande); `active` = se está viendo (los videos arrancan solos en presentación). */
  body: (big: boolean, active: boolean) => ReactNode;
}

function SlideBody({ slide, index, big, active }: { slide: Slide; index: number; big: boolean; active: boolean }) {
  return (
    <>
      <p className={cn("font-semibold tracking-wider text-sky-700 uppercase", big ? "text-sm sm:text-base" : "text-xs")}>
        {index + 1} · {slide.kicker}
      </p>
      <h3 className={cn("mt-1 font-bold text-slate-900", big ? "text-2xl sm:text-4xl lg:text-5xl" : "text-lg sm:text-xl")}>{slide.title}</h3>
      <div className={cn("text-slate-700", big ? "mt-6 text-lg sm:text-2xl" : "mt-4 text-sm sm:text-base")}>{slide.body(big, active)}</div>
    </>
  );
}

const LEVEL_DOT = { Amarilla: "bg-yellow-400", Naranja: "bg-orange-500", Roja: "bg-red-600" } as const;

function LevelTable({ rows, big }: { rows: [keyof typeof LEVEL_DOT, string][]; big: boolean }) {
  return (
    <ul className="divide-y divide-slate-100">
      {rows.map(([level, rule]) => (
        <li key={level} className={cn("flex items-baseline gap-3", big ? "py-3" : "py-2")}>
          <span className={cn("flex shrink-0 items-center gap-2 font-semibold text-slate-800", big ? "w-36" : "w-24")}>
            <span aria-hidden="true" className={cn("rounded-full", big ? "size-3.5" : "size-2.5", LEVEL_DOT[level])} />
            {level}
          </span>
          <span>{rule}</span>
        </li>
      ))}
    </ul>
  );
}

function Panel({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
      <p className="font-semibold text-slate-900">{title}</p>
      <p className="text-[0.8em] text-slate-500">{sub}</p>
      <div className="mt-2">{children}</div>
    </div>
  );
}

const SLIDES: Slide[] = [
  {
    kicker: "La idea",
    title: "La lluvia de arriba es la que inunda abajo",
    body: (big) => (
      <div className={cn("grid items-center gap-6", big && "md:grid-cols-[1.1fr_1fr]")}>
        <p className="leading-relaxed">
          En los desbordes de 2026, el agua que entró a Puerto Ayora bajó de la parte alta por la quebrada de <strong>La Cascada</strong>.
          Por eso el sistema vigila la lluvia <strong>arriba y abajo</strong>, de forma automática.
        </p>
        <IslandDiagram />
      </div>
    ),
  },
  {
    kicker: "Qué medimos",
    title: "Pluviómetros que envían su dato cada pocos minutos",
    body: () => (
      <div className="grid gap-3 sm:grid-cols-3">
        <Panel title="Parte alta" sub="Santa Cruz">
          Miconia (Bellavista) · El Manzanillo
        </Panel>
        <Panel title="Puerto Ayora" sub="Santa Cruz">
          M0191 (INAMHI) · EPMAPASC
        </Panel>
        <Panel title="San Cristóbal" sub="Puerto Baquerizo Moreno">
          M0221 (INAMHI)
        </Panel>
      </div>
    ),
  },
  {
    kicker: "Cuándo se activa",
    title: "Lo que pesa es la lluvia fuerte en pocas horas",
    body: (big) => (
      <>
        <div className="grid gap-4 md:grid-cols-2">
          <Panel title="Parte alta" sub="Lluvia en 3 horas">
            <LevelTable big={big} rows={[["Amarilla", "25 mm"], ["Naranja", "45 mm"], ["Roja", "90 mm"]]} />
          </Panel>
          <Panel title="Puerto Ayora" sub="Tabla SAT del CGREC">
            <LevelTable
              big={big}
              rows={[
                ["Amarilla", "35 mm en la tormenta o 20 mm/h por 2 h"],
                ["Naranja", "60 mm o 30 mm/h por 2 h"],
                ["Roja", "90 mm y lluvia intensa sostenida"],
              ]}
            />
          </Panel>
        </div>
        <p className="mt-3 text-[0.85em] text-slate-500">Con el suelo ya empapado, arriba basta menos lluvia. En la isla manda la zona con el nivel más alto.</p>
      </>
    ),
  },
  {
    kicker: "La curva de umbral",
    title: "¿La tormenta cruza la curva?",
    body: (big) => (
      <div className={cn("grid items-center gap-6", big && "lg:grid-cols-[1.5fr_1fr]")}>
        <CurveChart />
        <ul className="space-y-3 leading-relaxed">
          <li>
            <Swatch className="bg-red-600" /> La <strong>curva</strong>: cuánta lluvia podría desbordar la quebrada según el tiempo en que cae.
          </li>
          <li>
            <Swatch className="bg-violet-600" /> La lluvia <strong>acumulada</strong> desde que empezó la tormenta.
          </li>
          <li>
            Si la cruza, hay <strong>riesgo de desborde</strong>. Es una referencia que seguimos revisando con cada evento.
          </li>
        </ul>
      </div>
    ),
  },
  {
    kicker: "Cómo lo estamos comprobando",
    title: "Un modelo de la quebrada y del barrio",
    body: () => (
      <>
        <div className="flex flex-wrap items-center gap-2 text-[0.95em] font-semibold sm:gap-3">
          <Chip>Lluvia</Chip>
          <Arrow />
          <Chip>Agua en la quebrada (HEC-HMS)</Chip>
          <Arrow />
          <Chip>Agua en las calles (HEC-RAS)</Chip>
        </div>
        <p className="mt-5 leading-relaxed">
          Lo estamos probando con tres tormentas reales: el 30 de octubre y el 21 de noviembre, que inundaron, y el 16 de diciembre, que no.
          Los primeros resultados van en la dirección correcta, pero el modelo todavía adelanta la hora del desborde.
        </p>
      </>
    ),
  },
  {
    kicker: "Primeros resultados del modelo",
    title: "30 y 31 de octubre de 2026",
    body: (big, active) => <Video big={big} active={active} src="/videos/galapagos/la-cascada-30oct.mp4" poster="/videos/galapagos/la-cascada-30oct.jpg" />,
  },
  {
    kicker: "Primeros resultados del modelo",
    title: "21 de noviembre de 2026",
    body: (big, active) => <Video big={big} active={active} src="/videos/galapagos/la-cascada-21nov.mp4" poster="/videos/galapagos/la-cascada-21nov.jpg" />,
  },
  {
    kicker: "Para tener en cuenta",
    title: "Un sistema que se sigue afinando",
    body: () => (
      <ul className="list-disc space-y-2 pl-5 leading-relaxed">
        <li>Hay pocos eventos medidos: los umbrales y el modelo se revisan con cada tormenta nueva.</li>
        <li>Los pluviómetros pueden fallar; por eso cada zona tiene más de uno.</li>
        <li>Es un apoyo para decidir; no reemplaza las indicaciones de la Secretaría de Gestión de Riesgos ni del ECU 911.</li>
      </ul>
    ),
  },
];

function Swatch({ className }: { className: string }) {
  return <span aria-hidden="true" className={cn("mr-1.5 inline-block h-1 w-6 rounded-full align-middle", className)} />;
}

function Chip({ children }: { children: ReactNode }) {
  return <span className="rounded-full bg-sky-100 px-3 py-1.5 text-sky-900">{children}</span>;
}

function Arrow() {
  return <span aria-hidden="true" className="text-slate-400">→</span>;
}

function Video({ src, poster, big, active }: { src: string; poster: string; big: boolean; active: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (big && active) ref.current?.play().catch(() => {});
  }, [big, active]);
  return (
    <div className="flex flex-col items-center gap-2">
      <video
        ref={ref}
        controls
        playsInline
        muted
        preload={big ? "auto" : "none"}
        poster={poster}
        className={cn("aspect-[4/5] rounded-xl bg-slate-950 shadow-lg", big ? "h-[68dvh]" : "w-full max-w-sm")}
      >
        <source src={src} type="video/mp4" />
      </video>
      <p className="text-[0.75em] text-slate-500">Arriba, el agua en el barrio; abajo, la lluvia y el agua que baja por la quebrada.</p>
    </div>
  );
}

/** Corte simple de la isla: parte alta, quebrada y Puerto Ayora. */
function IslandDiagram() {
  return (
    <svg viewBox="0 0 420 200" className="w-full" role="img" aria-label="La lluvia de la parte alta baja por la quebrada hasta Puerto Ayora">
      <defs>
        <linearGradient id="md-land" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#4d7c0f" />
          <stop offset="1" stopColor="#365314" />
        </linearGradient>
      </defs>
      <rect x="0" y="170" width="420" height="30" fill="#0ea5e9" opacity=".35" />
      <path d="M0 170 L40 160 C120 140 150 60 230 45 C290 35 330 50 420 40 L420 200 L0 200 Z" fill="url(#md-land)" />
      {[260, 290, 320, 350, 380].map((x) => (
        <g key={x} stroke="#0284c7" strokeWidth="2.5" strokeLinecap="round">
          <line x1={x} y1={6} x2={x - 6} y2={20} />
          <line x1={x + 14} y1={14} x2={x + 8} y2={28} />
        </g>
      ))}
      <path d="M300 48 C250 70 200 100 150 128 C110 150 80 158 60 162" fill="none" stroke="#38bdf8" strokeWidth="5" strokeLinecap="round" strokeDasharray="10 7">
        <animate attributeName="stroke-dashoffset" from="34" to="0" dur="1s" repeatCount="indefinite" />
      </path>
      {[30, 46, 62, 78].map((x) => (
        <rect key={x} x={x} y={150 - (x % 3) * 2} width="11" height="12" fill="#f8fafc" stroke="#64748b" />
      ))}
      <text x="330" y="72" fill="#ecfccb" fontSize="14" fontWeight="700">Parte alta</text>
      <text x="168" y="98" fill="#e0f2fe" fontSize="13" fontWeight="600">Quebrada La Cascada</text>
      <text x="10" y="126" fill="#0f172a" fontSize="14" fontWeight="700">Puerto Ayora</text>
    </svg>
  );
}

/** Ejemplo de la curva de umbral con dos tormentas inventadas: una la cruza y otra no. */
function CurveChart() {
  const W = 560, H = 330, L = 52, R = 16, T = 16, B = 44, X = 12, Y = 140;
  const x = (h: number) => L + (h / X) * (W - L - R);
  const y = (mm: number) => H - B - (mm / Y) * (H - T - B);
  const curve = Array.from({ length: 48 }, (_, i) => 0.25 + (i * (X - 0.25)) / 47).map((h) => `${x(h)},${y(criticalMm(h))}`).join(" ");
  const crosses = [0, 12, 30, 55, 80, 98, 108];
  const stays = [0, 10, 22, 34, 44, 51, 57, 62, 65, 67, 69, 70, 71];
  const line = (v: number[]) => v.map((mm, h) => `${x(h)},${y(mm)}`).join(" ");
  // Cruce: entre la hora 4 (80 mm) y la 5 (98 mm), donde la tormenta alcanza la curva.
  let hc = 4;
  while (hc < 5 && 80 + 18 * (hc - 4) < criticalMm(hc)) hc += 0.01;
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Ejemplo: una tormenta cruza la curva y otra no">
        {[0, 20, 40, 60, 80, 100, 120, 140].map((mm) => (
          <g key={mm}>
            <line x1={L} x2={W - R} y1={y(mm)} y2={y(mm)} stroke="#e2e8f0" />
            <text x={L - 8} y={y(mm) + 4} textAnchor="end" fontSize="12" fill="#64748b">{mm}</text>
          </g>
        ))}
        {[0, 2, 4, 6, 8, 10, 12].map((h) => (
          <text key={h} x={x(h)} y={H - B + 18} textAnchor="middle" fontSize="12" fill="#64748b">{h} h</text>
        ))}
        <text x={(L + W - R) / 2} y={H - 6} textAnchor="middle" fontSize="12" fill="#475569">Horas desde que empezó la tormenta</text>
        <text x={14} y={(T + H - B) / 2} textAnchor="middle" fontSize="12" fill="#475569" transform={`rotate(-90 14 ${(T + H - B) / 2})`}>Lluvia (mm)</text>
        <polyline points={curve} fill="none" stroke="#dc2626" strokeWidth="3.5" />
        <polyline points={line(stays)} fill="none" stroke="#7c3aed" strokeWidth="3" opacity=".45" />
        <polyline points={line(crosses)} fill="none" stroke="#7c3aed" strokeWidth="3.5" />
        <circle cx={x(hc)} cy={y(criticalMm(hc))} r="8" fill="none" stroke="#dc2626" strokeWidth="2.5" />
        <text x={x(hc) + 14} y={y(criticalMm(hc)) + 26} fontSize="13" fontWeight="700" fill="#b91c1c">Cruza: riesgo de desborde</text>
        <text x={x(11.8)} y={y(71) + 20} textAnchor="end" fontSize="12" fill="#6d28d9" opacity=".8">Se queda debajo</text>
      </svg>
      <figcaption className="text-center text-[0.7em] text-slate-500">Ejemplo con dos tormentas inventadas</figcaption>
    </figure>
  );
}
