"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { IconTile } from "@/components/ui/IconTile";
import { ChevronDownIcon, CloseIcon, CloudRainIcon, MaximizeIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { CurveRaceVisual, DataFlowVisual, IslandVisual, LevelSimulator, ModelFlowVisual, NormalSoilVisual } from "./visuals";

interface MethodologyDialogProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Ventana para el público: cómo funciona la alerta de lluvia de Galápagos, en diapositivas
 * cortas. Se lee hacia abajo o, con «Ver como presentación», una a una en pantalla completa
 * (flechas, espacio o los botones; Esc sale). Las cifras son las del backend
 * (`santa-cruz-alert.ts`, `galapagos-rain.ts`): si cambian allá, cambiarlas aquí. Las
 * curvas son `CASCADA_CURVES`, las mismas de los gráficos de las estaciones. Gráficos en visuals.tsx, datos en
 * methodology-data.ts y videos en public/videos/galapagos.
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
      <style>{`@keyframes fadein{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}`}</style>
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




const SLIDES: Slide[] = [
  {
    kicker: "La idea",
    title: "La lluvia de arriba es la que inunda abajo",
    body: () => (
      <>
        <p className="mb-3 max-w-3xl leading-relaxed">
          Es una <strong>inundación fluvial</strong>: el agua que baja de la parte alta desborda <strong>La Cascada</strong> y entra a Puerto Ayora.
        </p>
        <IslandVisual />
      </>
    ),
  },
  {
    kicker: "Qué medimos",
    title: "Del pluviómetro al mapa, en minutos",
    body: () => <DataFlowVisual />,
  },
  {
    kicker: "Cuándo se activa",
    title: "Mueve la lluvia y mira el nivel",
    body: () => (
      <>
        <LevelSimulator />
        <p className="mt-3 text-[0.8em] text-slate-500">Mismas reglas que usa el sistema. Arriba pesa la lluvia fuerte en pocas horas; en Puerto Ayora, la tabla SAT del CGREC.</p>
      </>
    ),
  },
  {
    kicker: "La curva de umbral",
    title: "¿La tormenta cruza las curvas?",
    body: (_big, active) => <CurveRaceVisual active={active} />,
  },
  {
    kicker: "El suelo antes de la tormenta",
    title: "La lluvia de 5 días y las tres curvas",
    body: (_big, active) => <NormalSoilVisual active={active} />,
  },
  {
    kicker: "Cómo lo estamos comprobando",
    title: "Un modelo de La Cascada y del barrio",
    body: (_big, active) => <ModelFlowVisual active={active} />,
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
      <ul className="grid gap-3 sm:grid-cols-3">
        {[
          ["Pocos eventos", "Los umbrales y el modelo se revisan con cada tormenta nueva."],
          ["Equipos que fallan", "Por eso cada zona tiene más de un pluviómetro."],
          ["Un apoyo", "No reemplaza a la Secretaría de Gestión de Riesgos ni al ECU 911."],
        ].map(([title, text]) => (
          <li key={title} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="font-semibold text-slate-900">{title}</p>
            <p className="mt-1 text-[0.85em] text-slate-600">{text}</p>
          </li>
        ))}
      </ul>
    ),
  },
];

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
      <p className="text-[0.75em] text-slate-500">Arriba, la profundidad del agua en el barrio. Abajo, la lluvia y el agua que baja por La Cascada: cuando pasa la línea roja, se desborda hacia las casas.</p>
    </div>
  );
}

