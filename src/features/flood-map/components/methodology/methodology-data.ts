/**
 * Datos reales de los gráficos de la metodología (19/12/2026).
 *
 * Lluvia: hora a hora (mm), hora de Galápagos, desde la primera hora de la tormenta. La
 * tormenta se corta como en el visor: empieza con 1 mm/h y termina tras 3 horas secas.
 * Cada estación tiene su propia tormenta (su inicio). Parte alta = Miconia; Puerto Ayora = M0191 y,
 * donde no hay dato, EPMAPASC (archivo de 5 min de sati-archivo-lluvia).
 * Caudal: modelo HEC-HMS calibrado en La Cascada (m³/s cada 15 min, desde que empieza a crecer).
 * Generado con analisis-galapagos/modelacion_la_cascada/hec_hms (umbral_historicos/lluvia_5min_gal.csv
 * e hidrogramas_eventos_espacial_5min.csv).
 */

import type { SoilState } from "../../galapagos-report";

export type EventId = "30oct" | "21nov" | "16dic";

export interface RainSeries {
  name: string;
  color: string;
  /** Inicio de la tormenta en esta estación: [año, mes (1-12), día, hora] de Galápagos. */
  start: [number, number, number, number];
  /** Lluvia de cada hora (mm). */
  mm: number[];
}

export interface RainEvent {
  id: EventId;
  label: string;
  series: [RainSeries, RainSeries];
  /** El suelo antes de la tormenta: 38, 194 y 63 mm en los 5 días previos en la cuenca. */
  soil: SoilState;
  /** Lo que pasó de verdad. */
  observed: string;
  flooded: boolean;
}

export const RAIN_EVENTS: RainEvent[] = [
  {
    id: "30oct",
    label: "30 de octubre",
    soil: "normal",
    series: [
      { name: "Miconia (parte alta)", color: "#1d4ed8", start: [2026, 10, 30, 14], mm: [8.7, 28.7, 14.0, 9.6, 13.0, 46.4, 63.0, 50.3, 40.1, 18.1, 14.2, 21.8, 18.1, 6.6, 4.8, 3.0] },
      { name: "Puerto Ayora (parte baja)", color: "#7c3aed", start: [2026, 10, 30, 16], mm: [19.1, 18.0, 1.8, 2.2, 7.4, 0.3, 29.2, 26.1, 36.8, 34.9, 13.8, 1.6] },
    ],
    observed: "Hubo poca agua hacia las 21:00 y la inundación fuerte hacia la 01:00 del 31.",
    flooded: true,
  },
  {
    id: "21nov",
    label: "21 de noviembre",
    soil: "wet",
    series: [
      { name: "Miconia (parte alta)", color: "#1d4ed8", start: [2026, 11, 20, 20], mm: [4.6, 5.1, 5.8, 2.8, 0.0, 36.8, 36.1, 18.0, 16.0, 3.8, 3.3, 7.2, 21.5, 20.4, 6.2, 4.1, 1.8, 0.0, 0.0, 2.5] },
      { name: "Puerto Ayora (parte baja)", color: "#7c3aed", start: [2026, 11, 20, 19], mm: [2.3, 4.3, 2.0, 8.4, 0.0, 1.5, 0.0, 24.9, 29.7, 37.3, 12.5, 10.4, 23.6, 43.2, 15.0, 3.8, 3.1, 0.2, 0.0, 2.8, 5.5] },
    ],
    observed: "El barrio se inundó en la madrugada, menos que el 30 de octubre. La hora exacta está por confirmar.",
    flooded: true,
  },
  {
    id: "16dic",
    label: "16 de diciembre",
    soil: "wet",
    series: [
      { name: "Miconia (parte alta)", color: "#1d4ed8", start: [2026, 12, 16, 7], mm: [2.0, 1.0, 3.1, 1.0, 0.0, 6.1, 57.9, 8.7, 14.9, 7.4, 0.8, 0.2, 0.8, 6.3, 8.7, 2.0] },
      { name: "Puerto Ayora (parte baja)", color: "#7c3aed", start: [2026, 12, 16, 5], mm: [1.2, 5.7, 9.6, 5.4, 2.1, 1.4, 0.0, 0.0, 0.1, 0.7, 12.1, 6.3, 3.3, 0.1, 1.0, 7.6, 1.1] },
    ],
    observed: "Llovió fuerte en la parte alta y bajó agua por La Cascada, pero no se desbordó.",
    flooded: false,
  },
];

/** Caudal del modelo en La Cascada (m³/s cada 15 minutos). */
export const MODEL_FLOW: Record<EventId, number[]> = {
  "30oct": [1, 2, 3, 6, 11, 17, 23, 32, 43, 55, 68, 78, 82, 83, 84, 86, 87, 88, 85, 81, 80, 81, 85, 94, 109, 127, 148, 182, 227, 269, 291, 287, 263, 237, 225, 228, 235, 242, 243, 234, 215, 197, 188, 189, 193, 198, 203, 210, 219, 225, 221],
  "21nov": [15, 12, 10, 8, 6, 7, 14, 33, 63, 94, 124, 147, 164, 174, 181, 181, 177, 171, 167, 164, 159, 153, 141, 121, 98, 78, 65, 57, 53, 52, 55, 64, 76, 89, 106, 129, 156, 177, 185, 180, 168, 155, 140, 119, 96, 76, 60, 50, 42, 36, 31, 26, 21, 17, 13, 10, 7, 5, 4],
  "16dic": [3, 3, 5, 9, 15, 27, 53, 93, 133, 155, 150, 122, 90, 71, 67, 72, 79, 82, 79, 72, 63, 55, 47, 37, 28, 21, 16, 11, 8, 6, 5],
};

/** Caudal con el que el modelo desborda la quebrada hacia el barrio (m³/s). */
export const MODEL_OVERFLOW = 170;
