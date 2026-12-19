"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { IconTile } from "@/components/ui/IconTile";
import { CloseIcon, CloudRainIcon, MountainIcon, ShieldIcon, WavesIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

interface MethodologyDialogProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Ventana para el público: cómo funciona la alerta de lluvia de Galápagos (qué se mide,
 * con qué umbrales se decide el nivel, cómo se comprobó con el modelo de La Cascada y sus
 * límites), con las animaciones del 30/10 y el 21/11. Las cifras son las del backend
 * (`santa-cruz-alert.ts`, `galapagos-rain.ts`) y de `criticalMm` en galapagos-report.ts:
 * si cambian allá, cambiarlas aquí. Los videos están en public/videos/galapagos.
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
  return (
    <>
      <header className="flex items-start gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6 sm:py-4">
        <IconTile className="bg-sky-700 text-white shadow-sm shadow-sky-700/30">
          <CloudRainIcon className="size-4.5" />
        </IconTile>
        <div className="min-w-0 flex-1">
          <h2 id="methodology-title" className="text-sm font-semibold text-slate-900 sm:text-lg">
            Cómo funciona la alerta de lluvia en Galápagos
          </h2>
          <p className="text-xs text-slate-500 sm:text-sm">Qué medimos, cómo se decide el nivel de alerta y cómo lo comprobamos</p>
        </div>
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
        <div className="mx-auto max-w-4xl space-y-10 px-4 py-6 sm:px-8 sm:py-8">
          {/* La idea */}
          <section className="rounded-2xl bg-gradient-to-br from-sky-800 to-slate-900 p-5 text-white shadow-lg sm:p-7">
            <p className="text-[11px] font-semibold tracking-wider text-sky-200 uppercase">La idea en pocas palabras</p>
            <p className="mt-2 text-base leading-relaxed sm:text-lg">
              Las inundaciones de Puerto Ayora no las causa la lluvia que cae sobre el pueblo, sino el agua que baja de la parte alta de
              la isla por la quebrada de La Cascada. Por eso el sistema mira la lluvia <strong>arriba y abajo</strong>, de forma
              automática, y la compara con la cantidad que, según lo que ya ocurrió, hace desbordar la quebrada.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-sky-100">
              Lo que inunda es la lluvia fuerte en pocas horas, no el total del día. En Miconia (parte alta) cayeron 168 mm en 3 horas
              el 30 de octubre de 2026 y la quebrada se desbordó. El 24 de noviembre cayeron 155 mm en total, pero repartidos, sin pasar
              de 35 mm en 3 horas, y no pasó nada.
            </p>
          </section>

          {/* Paso a paso */}
          <section>
            <SectionTitle kicker="1" title="Paso a paso" />
            <ol className="mt-4 grid gap-3 sm:grid-cols-2">
              <Step n={1} title="Medir">
                Cinco pluviómetros envían su dato cada pocos minutos. En Santa Cruz, dos en la parte alta (Miconia en Bellavista, a 422 m,
                y El Manzanillo) y dos en Puerto Ayora (M0191 del INAMHI y EPMAPASC). En San Cristóbal, M0221 del INAMHI.
              </Step>
              <Step n={2} title="Revisar el dato">
                Si un pluviómetro marca cero mientras el vecino registra lluvia fuerte, se señala como posible falla y decide el otro. Una
                estación sin dato por más de 6 horas aparece como caída.
              </Step>
              <Step n={3} title="Comparar con los umbrales">
                La lluvia de cada zona se compara con los límites de la tabla de abajo. En cada zona manda la estación con el nivel más
                alto, y en la isla manda la zona más alta.
              </Step>
              <Step n={4} title="Avisar">
                El nivel (verde, amarillo, naranja o rojo) se ve en el mapa. Cada estación tiene su gráfico y un reporte descargable con la
                lluvia hora a hora y por qué se activó el nivel.
              </Step>
            </ol>
            <p className="mt-3 text-sm text-slate-600">
              Una tormenta se da por terminada tras <strong>3 horas seguidas sin llover</strong> (menos de 1 mm por hora); desde ahí se
              empieza a contar de nuevo.
            </p>
          </section>

          {/* Umbrales */}
          <section>
            <SectionTitle kicker="2" title="Los umbrales de Santa Cruz" />
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <ZoneCard
                icon={<MountainIcon className="size-4" />}
                title="Parte alta"
                subtitle="Miconia y El Manzanillo · lluvia en 3 horas"
                rows={[
                  ["Amarilla", "25 mm o más"],
                  ["Naranja", "45 mm o más"],
                  ["Roja", "90 mm o más"],
                ]}
                note="Si en las 24 horas anteriores ya cayeron más de 80 mm, el suelo está empapado y basta menos: naranja desde 15 mm y roja desde 45 mm. También es roja si caen 180 mm o más en 6 horas."
              />
              <ZoneCard
                icon={<WavesIcon className="size-4" />}
                title="Puerto Ayora"
                subtitle="M0191 y EPMAPASC · tabla SAT del CGREC"
                rows={[
                  ["Amarilla", "35 mm en la tormenta, o 20 mm/h durante 2 horas"],
                  ["Naranja", "60 mm en la tormenta, o 30 mm/h durante 2 horas"],
                  ["Roja", "90 mm en la tormenta y además 20 mm/h durante 3 horas o 30 mm/h durante 2"],
                ]}
                note="La tormenta se cuenta hasta 24 horas. También es roja si caen 70 mm en 3 horas o 110 mm en 6 horas."
              />
            </div>
            <p className="mt-3 text-sm text-slate-600">
              El nivel del mar se muestra como dato, pero no cambia la alerta: de cinco desbordes revisados, solo uno coincidió con marea
              alta.
            </p>
            <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
              <p className="font-semibold text-slate-900">San Cristóbal (M0221)</p>
              <p className="mt-1">
                Alarma con unos 25 mm en 5 horas, o cuando a una tanda de 15 mm le sigue otra parecida tras una pausa. Alarma extrema con
                70 mm en 3 horas o 110 mm en 6 horas.
              </p>
            </div>
          </section>

          {/* Curva de umbral */}
          <section>
            <SectionTitle kicker="3" title="La curva de lluvia que inunda" />
            <div className="mt-4 grid items-center gap-5 md:grid-cols-[1fr_auto]">
              <div className="space-y-3 text-sm leading-relaxed text-slate-700">
                <p>
                  El gráfico de cada estación muestra la lluvia acumulada desde que empezó la tormenta y una curva roja: la{" "}
                  <strong>curva de umbral de La Cascada</strong>. Indica cuánta lluvia, en un tiempo dado, desborda la quebrada.
                </p>
                <p>
                  Cuanto más rápido llueve, menos lluvia hace falta. Si la lluvia de la tormenta pasa la curva en cualquier tramo de horas
                  seguidas, la quebrada puede desbordarse. La curva sirve de referencia y no cambia el nivel de alerta.
                </p>
              </div>
              <table className="w-full overflow-hidden rounded-xl bg-white text-sm shadow-sm ring-1 ring-slate-200 md:w-64">
                <thead className="bg-slate-100 text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold">En</th>
                    <th className="px-3 py-2 text-right font-semibold">Lluvia que desborda</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {[
                    ["1 hora", 60],
                    ["2 horas", 71],
                    ["3 horas", 79],
                    ["6 horas", 95],
                    ["24 horas", 135],
                  ].map(([d, mm]) => (
                    <tr key={d}>
                      <td className="px-3 py-1.5 whitespace-nowrap text-slate-600">{d}</td>
                      <td className="px-3 py-1.5 text-right font-semibold text-slate-900">{mm} mm</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Modelo */}
          <section>
            <SectionTitle kicker="4" title="Cómo lo comprobamos: un modelo de La Cascada" />
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Step n={1} title="De la lluvia al caudal">
                Un modelo hidrológico (HEC-HMS) reparte la lluvia de las estaciones sobre los 29 km² que drenan hacia La Cascada y calcula
                cuánta agua llega a la quebrada minuto a minuto.
              </Step>
              <Step n={2} title="Del caudal a las calles">
                Un modelo hidráulico en dos dimensiones (HEC-RAS) mueve esa agua sobre un levantamiento LIDAR del barrio, con detalle de
                medio metro, y muestra por dónde corre y qué profundidad alcanza.
              </Step>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-slate-700">
              Lo ajustamos con tres tormentas reales: el <strong>30 de octubre</strong> y el <strong>21 de noviembre</strong>, que inundaron
              el barrio, y el <strong>16 de diciembre</strong>, que trajo lluvia fuerte pero no lo inundó. El modelo distingue bien los tres
              casos: la quebrada se desborda hacia el barrio cuando llegan unos <strong>170 m³ de agua por segundo</strong>.
            </p>
          </section>

          {/* Videos */}
          <section>
            <SectionTitle kicker="5" title="Las inundaciones en el modelo" />
            <p className="mt-2 text-sm text-slate-600">
              Arriba, el agua sobre el barrio (más oscuro = más profunda). Abajo, la lluvia y el agua que baja por la quebrada; la línea roja
              marca desde dónde se desborda.
            </p>
            <div className="mt-4 grid gap-5 sm:grid-cols-2">
              <Video src="/videos/galapagos/la-cascada-30oct.mp4" poster="/videos/galapagos/la-cascada-30oct.jpg" title="30 y 31 de octubre de 2026" />
              <Video src="/videos/galapagos/la-cascada-21nov.mp4" poster="/videos/galapagos/la-cascada-21nov.jpg" title="21 de noviembre de 2026" />
            </div>
          </section>

          {/* Límites */}
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:p-6">
            <div className="flex items-center gap-2 text-amber-900">
              <ShieldIcon className="size-4" />
              <h3 className="text-sm font-semibold sm:text-base">Lo que conviene saber</h3>
            </div>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-amber-950/90">
              <li>Hay pocos eventos registrados: los pluviómetros de la parte alta miden desde agosto de 2026. Los umbrales se revisan con cada tormenta nueva.</li>
              <li>Los pluviómetros pueden fallar o dejar de transmitir; por eso cada zona tiene más de uno.</li>
              <li>El modelo acierta qué tormentas inundan, pero todavía adelanta la hora del desborde; lo seguimos afinando.</li>
              <li>Esta herramienta apoya la toma de decisiones y no reemplaza las indicaciones oficiales de la Secretaría de Gestión de Riesgos ni del ECU 911.</li>
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}

function SectionTitle({ kicker, title }: { kicker: string; title: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-sky-700 text-xs font-bold text-white">{kicker}</span>
      <h3 className="text-base font-semibold text-slate-900 sm:text-lg">{title}</h3>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="list-none rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-semibold tracking-wider text-sky-700 uppercase">Paso {n}</p>
      <p className="mt-0.5 font-semibold text-slate-900">{title}</p>
      <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{children}</p>
    </li>
  );
}

const LEVEL_DOT: Record<string, string> = { Amarilla: "bg-yellow-400", Naranja: "bg-orange-500", Roja: "bg-red-600" };

function ZoneCard({ icon, title, subtitle, rows, note }: { icon: ReactNode; title: string; subtitle: string; rows: [string, string][]; note: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2.5">
        <IconTile className="size-8 bg-sky-50 text-sky-700">{icon}</IconTile>
        <div>
          <p className="font-semibold text-slate-900">{title}</p>
          <p className="text-xs text-slate-500">{subtitle}</p>
        </div>
      </div>
      <ul className="mt-3 divide-y divide-slate-100">
        {rows.map(([level, rule]) => (
          <li key={level} className="flex items-start gap-3 py-2 text-sm">
            <span className="flex w-20 shrink-0 items-center gap-1.5 font-semibold text-slate-800">
              <span aria-hidden="true" className={cn("size-2.5 rounded-full", LEVEL_DOT[level])} />
              {level}
            </span>
            <span className="text-slate-600">{rule}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs leading-relaxed text-slate-500">{note}</p>
    </div>
  );
}

function Video({ src, poster, title }: { src: string; poster: string; title: string }) {
  return (
    <figure className="overflow-hidden rounded-xl bg-slate-950 shadow-lg ring-1 ring-slate-900/10">
      <video controls playsInline preload="none" poster={poster} className="aspect-[4/5] w-full bg-slate-950">
        <source src={src} type="video/mp4" />
      </video>
      <figcaption className="px-4 py-2.5 text-sm font-semibold text-white">{title}</figcaption>
    </figure>
  );
}
