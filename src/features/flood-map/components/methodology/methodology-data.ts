/**
 * Datos reales de los gráficos de la metodología (19/12/2026).
 *
 * Lluvia: hora a hora (mm) en la cuenca, hora de Galápagos, desde la primera hora de la tormenta (empieza con
 * 1 mm/h y termina tras 3 horas secas). Como en el servidor (`basinRain`): 0,62 · parte alta + 0,38 · parte baja;
 * arriba, el promedio de Miconia y El Manzanillo (las que tengan dato); abajo, la que más marca.
 * Caudal: modelo HEC-HMS calibrado en La Cascada (m³/s cada 15 min, desde que empieza a crecer).
 * Generado con analisis-galapagos/modelacion_la_cascada/hec_hms (umbral_historicos/cuenca_dos_estaciones.csv
 * e hidrogramas_eventos_espacial_5min.csv; el 22/12, evento_22dic.py).
 */

import type { SoilState } from "../../galapagos-report";

export type EventId = "30oct" | "21nov" | "16dic" | "22dic";

type Start = [number, number, number, number];

export interface RainEvent {
  id: EventId;
  label: string;
  /** El suelo antes de la tormenta: 39, 194, 63 y 105 mm en los 5 días previos en la cuenca. */
  soil: SoilState;
  /** Inicio de la tormenta: [año, mes (1-12), día, hora] de Galápagos. */
  start: Start;
  /** Lluvia de cada hora en la cuenca (mm). */
  mm: number[];
  /** Animación de HEC-RAS: horas de la tormenta en que empieza y termina. */
  video: { src: string; from: number; to: number };
}

export const RAIN_EVENTS: RainEvent[] = [
  {
    id: "30oct",
    label: "30 de octubre",
    soil: "normal",
    start: [2026, 10, 30, 14],
    mm: [5.05, 12.16, 13.87, 12.11, 12.54, 26.48, 53.52, 28.32, 37.71, 19.85, 22.79, 27.58, 15.47, 3.96, 3.2, 1.67],
    video: { src: "/videos/galapagos/la-cascada-30oct", from: 4, to: 15 },
  },
  {
    id: "21nov",
    label: "21 de noviembre",
    soil: "wet",
    start: [2026, 11, 20, 20],
    mm: [5.1, 4.34, 6.85, 1.24, 0.57, 25.97, 30.8, 24.32, 22.36, 6.99, 6.38, 14.85, 30.87, 17.86, 5.03, 3.52, 1.18, 0, 1.14, 3.82],
    video: { src: "/videos/galapagos/la-cascada-21nov", from: 4, to: 18 },
  },
  {
    id: "16dic",
    label: "16 de diciembre",
    soil: "wet",
    start: [2026, 12, 16, 6],
    mm: [2.63, 5.12, 2.86, 2.54, 1.38, 0, 5.21, 35.01, 6.09, 14.55, 8.81, 2.43, 0.1, 1.48, 8.09, 4.66, 1.14],
    video: { src: "/videos/galapagos/la-cascada-16dic", from: 6, to: 18 },
  },
  {
    id: "22dic",
    label: "22 de diciembre",
    soil: "wet",
    start: [2026, 12, 22, 12],
    mm: [27.47, 26.05, 1.27],
    video: { src: "/videos/galapagos/la-cascada-22dic", from: 0, to: 8 },
  },
];

/** Horas de tormenta por segundo de video: 30 cuadros por segundo y 8 cuadros cada 5 minutos (animacion_evento.py). */
export const VIDEO_HOURS_PER_SECOND = 0.3125;

/** Los 5 días previos al 30 de octubre en la cuenca (mm por hora), solo con Miconia arriba, como el servidor clasifica el suelo. */
export const BEFORE_30OCT = [0, 0.12, 0, 0, 0, 0, 0, 0, 0.19, 0, 0, 0, 0, 0, 0, 0, 0.12, 0, 0.19, 0.81, 0, 0.31, 0, 0.12, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2.54, 0.62, 0.93, 0, 0, 0, 0, 0, 0, 0, 0.03, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.19, 0.31, 0.81, 0.12, 0, 2.36, 0.81, 0.19, 0.12, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.19, 0.46, 2.48, 0.62, 0.19, 0.19, 0, 1.07, 0.12, 0.04, 1.45, 2.29, 4.25, 7.76, 3.54, 1.62, 0.61, 0.31, 0.74];

/** Caudal del modelo en La Cascada (m³/s cada 15 minutos). */
export const MODEL_FLOW: Record<EventId, number[]> = {
  "30oct": [1, 2, 3, 6, 11, 17, 23, 32, 43, 55, 68, 78, 82, 83, 84, 86, 87, 88, 85, 81, 80, 81, 85, 94, 109, 127, 148, 182, 227, 269, 291, 287, 263, 237, 225, 228, 235, 242, 243, 234, 215, 197, 188, 189, 193, 198, 203, 210, 219, 225, 221],
  "21nov": [15, 12, 10, 8, 6, 7, 14, 33, 63, 94, 124, 147, 164, 174, 181, 181, 177, 171, 167, 164, 159, 153, 141, 121, 98, 78, 65, 57, 53, 52, 55, 64, 76, 89, 106, 129, 156, 177, 185, 180, 168, 155, 140, 119, 96, 76, 60, 50, 42, 36, 31, 26, 21, 17, 13, 10, 7, 5, 4],
  "16dic": [3, 3, 5, 9, 15, 27, 53, 93, 133, 155, 150, 122, 90, 71, 67, 72, 79, 82, 79, 72, 63, 55, 47, 37, 28, 21, 16, 11, 8, 6, 5],
  "22dic": [2, 8, 20, 40, 62, 78, 77, 60, 40, 25, 15, 9, 5, 3],
};

/** Caudal con el que el modelo desborda la quebrada hacia el barrio (m³/s). */
export const MODEL_OVERFLOW = 170;
