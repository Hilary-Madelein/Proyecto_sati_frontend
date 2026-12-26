"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ResponsivePanel } from "@/components/shared/ResponsivePanel";
import { FloatingButton } from "@/components/ui/FloatingButton";
import { IconTile } from "@/components/ui/IconTile";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { AlertTriangleIcon, CircleDotIcon, CloudRainIcon, HistoryIcon, LayersIcon } from "@/components/ui/icons";
import { SatLoginDialog } from "@/features/sat-access/SatLoginDialog";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import {
  SEVERITY_ORDER,
  DATA_REFRESH_MS,
  DEFAULT_EVENT_FILTERS,
  DEFAULT_LAYER_VISIBILITY,
  DEFAULT_OVERLAY_OPACITY,
  DEFAULT_RISK_COMPONENT,
  RISK_COMPONENTS,
  DEFAULT_FORECAST_DAY,
  FORECAST_DAY_LABELS,
  EVENT_PERIODS,
  observedRainLegendLayer,
  RAIN_FORECAST_LEGEND_LAYER,
  FORECAST_WINDOW_HOURS,
  FORECAST_DAYS,
  RAIN_FADE_MS,
} from "../constants";
import { prefetchRainImage, useRainImage } from "../hooks/useRainImage";
import { useRainLegends } from "../hooks/useRainLegends";
import { DEFAULT_PARISH_FILTERS, filterParishes, type ParishFilters } from "../parish-filters";
import { useCantonAnalysis } from "../hooks/useCantonAnalysis";
import { useProvinceGeometries } from "../hooks/useProvinceGeometries";
import { buildCaptureLegend } from "../capture-legend";
import { captureMap, captureStamp, downloadGif, northOf, renderMapImageWithLayout, tilesLoaded, type RenderedMapImage } from "../map-capture";
import type { Map as LeafletMap } from "leaflet";
import { useProvinces, type ProvinceFeature } from "../hooks/useProvinceGeometries";
import { isInSelectedProvinces, isPointInProvinces, layerInProvinces, scopeTitle } from "../province-filter";
import { ProvinceSummaryPanel, type ProvinceSummary, type SummaryTarget } from "./panels/ProvinceSummaryPanel";
import { SummarySidebar } from "./panels/SummarySidebar";
import { useFeatureDetail, type VisibleRiskLayer } from "../hooks/useFeatureDetail";
import { useRiskLayers } from "../hooks/useRiskLayers";
import { useWeatherStations } from "../hooks/useWeatherStations";
import { BRIDGES_LAYER_ID, RISK_LAYER_STYLES, riskClassOf, riskDataId, riskLayerView, riskPeriodLabel, styleForMap, type RiskLayerStyle, type RiskPeriodDays } from "../risk-layers";
import { placeName, ACTION_LAYER_IDS, timelineActions, type TimelineAction } from "../action-timeline";
import { closuresForMap, conditionOf, DEFAULT_CLOSURE_FILTERS, isClosed, ROAD_CLOSURES_LAYER_ID, type ClosureFilters } from "../road-closures";
import { alertLevelForDay, filterEvents } from "../utils";
import { cantonTotals, headlineFigures, provinceValues, RANK_INDICATORS, rankProvinces, SHADING_COLORS, type RankIndicator } from "../province-summary";
import type { RiverTarget } from "../hooks/useRiverForecast";
import type { EventSeverity, FlashFloodLikelihood, Semaphore,
  ActiveLayer,
  ParishAlert,
  EventFilters,
  OverlayOpacity,
  RiskComponentId,
  RiskFeature,
  FloodLayerId,
  FloodMapData,
  LayerVisibility,
  DailyRainForecast,
  ForecastDay,
  ForecastWindowHours,
  ObservedAccumulatedRain,
  ObservedRainAvailability,
  ObservedRainProduct,
  RainForecastAvailability,
  RainForecastLayer,
  RainWindowHours,
  WindowRainForecast,
  SelectedRiver,
} from "../types";
import { RainLegend } from "./map/RainLegend";
import { RiverAlertLegend } from "./map/RiverAlertLegend";
import { SeaTemperatureLegend } from "./map/SeaTemperatureLegend";
import { ParishAlertPanel } from "./panels/ParishAlertPanel";
import { RoadClosuresPanel } from "./panels/RoadClosuresPanel";
import { ActionsTimelineDialog } from "./timeline/ActionsTimelineDialog";
import { EventsPerDayWidget } from "./panels/EventsPerDayWidget";
import { CriticalEventsPanel, EventsExpandButton } from "./panels/CriticalEventsPanel";
import { RISK_COMPONENT_ICONS, RiskComponentBar } from "./navigation/RiskComponentBar";
import { ActiveLayersBar } from "./panels/ActiveLayersBar";
import { FloodHubSection, RiversSection } from "./panels/FloodLayersSection";
import { PreparednessSection } from "./panels/PreparednessSection";
import { ProvincialRoadsRow } from "./panels/ProvincialRoadsRow";
import { RiskLayersSection } from "./panels/RiskLayersSection";
import { ObservedRainSection } from "./panels/ObservedRainSection";
import { RainForecastSection } from "./panels/RainForecastSection";
import { SeaTemperatureSection } from "./panels/SeaTemperatureSection";
import { WeatherStationsRow } from "./panels/WeatherStationsRow";
import { FeatureDetailPanel } from "./panels/FeatureDetailPanel";
import { ImergRow } from "./panels/ImergRow";
import { RiverPanel } from "./river/RiverPanel";

// Leaflet usa `window`: el mapa se renderiza solo en el navegador.
const FloodMap = dynamic(() => import("./map/FloodMap"), {
  ssr: false,
  loading: () => (
    <div className="grid size-full place-items-center bg-slate-100">
      <div className="flex items-center gap-3 rounded-xl bg-white px-4 py-3 text-sm font-medium text-slate-600 shadow-sm ring-1 ring-slate-200">
        <span className="size-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
        Cargando mapa…
      </div>
    </div>
  ),
});

// El SAT de Santa Cruz (presentación de La Cascada): su código solo se descarga después de entrar.
const MethodologyDialog = dynamic(() => import("./methodology/MethodologyDialog").then((module) => module.MethodologyDialog), { ssr: false });

type PanelId = "layers" | "events";

/** Animación de la lluvia: cuánto se ve cada paso en el mapa, y en el GIF (más el fundido entre uno y otro). */
const RAIN_ANIMATION_STEP_MS = 1500;
const RAIN_GIF_HOLD_MS = 1200;
const RAIN_GIF_FADE_FRAMES = 6;
const RAIN_GIF_FADE_FRAME_MS = 60;

/** Qué recorre la animación: las ventanas de las próximas horas o los días de la corrida. */
type RainAnimationMode = "hours" | "days";
type RainStep = { kind: "hours"; hours: ForecastWindowHours } | { kind: "day"; day: ForecastDay };
const stepKey = (step: RainStep) => (step.kind === "hours" ? `h${step.hours}` : `d${step.day}`);

/** Espera a que `ready()` se cumpla dos veces seguidas (estable), revisando cada 250 ms; error si pasa `maxMs`. */
function waitUntil(ready: () => boolean, maxMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    let hits = 0;
    const check = () => {
      hits = ready() ? hits + 1 : 0;
      if (hits >= 2) return resolve();
      if (Date.now() - started > maxMs) return reject(new Error("la lluvia de esa ventana no terminó de cargar"));
      setTimeout(check, 250);
    };
    check();
  });
}

const POWER_PLANTS_LAYER_ID = "power-plants";

/** La capa que enciende cada cuadro del resumen que abre una capa. */
const SUMMARY_LAYERS: Record<Exclude<SummaryTarget, "events" | "closures" | "analysis" | "rivers">, string> = {
  preventive: ACTION_LAYER_IDS[0],
  response: ACTION_LAYER_IDS[1],
  bridges: BRIDGES_LAYER_ID,
  schools: "schools-floods",
  health: "health-centers-floods",
  "power-plants": POWER_PLANTS_LAYER_ID,
  shelters: "shelters",
  machinery: "machinery-by-province",
  "road-events": "road-adverse-events",
};

export function FloodMonitor({ data, satUnlocked: satUnlockedOnLoad = false }: { data: FloodMapData; satUnlocked?: boolean }) {
  const router = useRouter();
  // Lluvia pronosticada (WRF), un día a la vez
  const [forecastDay, setForecastDay] = useState<ForecastDay>(() => initialForecastDay(data.rain));
  // O una ventana de las próximas horas; null = se ve el día de la corrida.
  const [forecastHours, setForecastHours] = useState<ForecastWindowHours | null>(null);
  const forecastBlock = useForecastBlock();
  const [provinceBarSlot, setProvinceBarSlot] = useState<HTMLElement | null>(null);
  const [galapagosSlot, setGalapagosSlot] = useState<HTMLElement | null>(null);
  const mapAreaRef = useRef<HTMLDivElement>(null);
  // Apagada al inicio para que la vista inicial muestre solo la red de ríos.
  const [showRain, setShowRain] = useState(false);
  const [rainLoading, setRainLoading] = useState(false);
  // Animación de las ventanas del pronóstico (3 → 6 → 12 → 24 h) y su descarga como GIF.
  const [animatingRain, setAnimatingRain] = useState(false);
  const [rainExport, setRainExport] = useState<{ done: number; total: number } | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  // Lluvia observada (satélite). Apagada al inicio, como la pronosticada.
  const [showObservedRain, setShowObservedRain] = useState(false);
  const [observedProduct, setObservedProduct] = useState<ObservedRainProduct>(() => initialObservedProduct(data.observedRain));
  const [observedHours, setObservedHours] = useState<RainWindowHours>(24);
  const [observedRainLoading, setObservedRainLoading] = useState(false);
  // Lluvia medida en las estaciones del INAMHI. Apagada al inicio; se pide al encenderla.
  const [showStations, setShowStations] = useState(true);
  const stations = useWeatherStations(showStations);
  // Lluvia IMERG (NASA) de la última media hora. Apagada al inicio.
  const [showImerg, setShowImerg] = useState(false);
  // Opacidad de las capas de imagen, para que se distingan al superponerlas.
  const [opacity, setOpacity] = useState<OverlayOpacity>({ ...DEFAULT_OVERLAY_OPACITY });
  const opacityHandler = (key: keyof OverlayOpacity) => (value: number) => setOpacity((current) => ({ ...current, [key]: value }));
  // Anomalía de la temperatura del mar (El Niño)
  const [showSea, setShowSea] = useState(false);
  const [seaLoading, setSeaLoading] = useState(false);
  // Caudales (GEOGLOWS)
  const [alertDayIndex, setAlertDayIndex] = useState(0);
  const [riverTarget, setRiverTarget] = useState<RiverTarget | null>(null);

  const [layers, setLayers] = useState<LayerVisibility>(DEFAULT_LAYER_VISIBILITY);
  // Capas de gestión del riesgo (servicios de ArcGIS y GeoJSON propios): apagadas al inicio, se piden al encenderlas.
  const [riskLayersOn, setRiskLayersOn] = useState<ReadonlySet<string>>(() => new Set());
  // Línea de tiempo de las acciones preventivas y de respuesta del MIT (ventana aparte), y la
  // acción que se ubica en ella al abrirla desde su ficha en el mapa.
  const [showTimeline, setShowTimeline] = useState(false);
  const [showMethodology, setShowMethodology] = useState(false);
  // El SAT de Santa Cruz pide el usuario y la contraseña genéricos (ver features/sat-access).
  const [satUnlocked, setSatUnlocked] = useState(satUnlockedOnLoad);
  const [showSatLogin, setShowSatLogin] = useState(false);
  const openSat = () => (satUnlocked ? setShowMethodology(true) : setShowSatLogin(true));
  const onSatUnlocked = useCallback(() => {
    setSatUnlocked(true);
    setShowSatLogin(false);
    setShowMethodology(true);
  }, []);
  const [timelineFocus, setTimelineFocus] = useState<string | null>(null);
  const openTimeline = (focusKey: string | null = null) => {
    setTimelineFocus(focusKey);
    setShowTimeline(true);
  };
  // Pestañas del panel de eventos: eventos de la SNGR, alerta de inundación por parroquia
  // (lluvia de 3, 6, 12 y 24 h) y cierres viales (reportes de novedad vial del MIT).
  // Al cargar, el mapa muestra los eventos críticos; la alerta de inundación, al abrirla, empieza solo con las de alerta muy alta (ver DEFAULT_LEVELS).
  const [eventsTab, setEventsTab] = useState<"events" | "analysis" | "closures">("events");
  // Provincias elegidas (en el mapa o en el resumen; una o varias): filtran las capas y los paneles.
  const provinces = useProvinces();
  const [selectedProvinces, setSelectedProvinces] = useState<ProvinceFeature[]>([]);
  const anyProvince = selectedProvinces.length > 0;
  // Agregando provincias: un clic en el mapa agrega (o quita) una, en vez de mostrar la lluvia o el río.
  const [addingProvinces, setAddingProvinces] = useState(false);
  // Varias capas pueden salir de la misma del backend (p. ej. albergues y campamentos): se pide una vez.
  // Con la línea de tiempo abierta se piden también las dos capas de acciones; con la pestaña de cierres, la de cierres.
  const [desktopPanels, setDesktopPanels] = useState<Record<PanelId, boolean>>(() => ({
    // Cerrados al inicio: el mapa a la vista; se abren con sus botones.
    layers: false,
    events: false,
  }));
  const [mobileSheet, setMobileSheet] = useState<PanelId | null>(null);
  // El resumen pide sus datos solo mientras está abierto.
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  // Ranking de provincias del resumen: por qué se ordenan y si se pintan en el mapa.
  const [rankIndicator, setRankIndicator] = useState<RankIndicator>("events");
  const [shadeProvinces, setShadeProvinces] = useState(false);
  const summaryOpen = summaryExpanded;
  const riskLayerState = useRiskLayers([
    ...new Set([
      ...RISK_LAYER_STYLES.filter((style) => riskLayersOn.has(style.id)).map(riskDataId),
      ...(showTimeline || summaryOpen ? ACTION_LAYER_IDS : []),
      ...(eventsTab === "closures" || summaryOpen ? [ROAD_CLOSURES_LAYER_ID] : []),
      // Para el resumen: los puentes y las centrales eléctricas, aunque su capa esté apagada.
      ...(summaryOpen ? RISK_LAYER_STYLES.filter((style) => style.id === BRIDGES_LAYER_ID || style.id === POWER_PLANTS_LAYER_ID).map(riskDataId) : []),
    ]),
  ]);
  // Periodo elegido en las capas con fecha (si no se eligió, el de la capa).
  const [riskPeriods, setRiskPeriods] = useState<Record<string, RiskPeriodDays>>({});
  // Capas de un solo color que se pidió colorear por su clase (la red vial por estado), y la opacidad de cada capa.
  const [coloredLayers, setColoredLayers] = useState<ReadonlySet<string>>(new Set());
  const isColored = (style: RiskLayerStyle) => coloredLayers.has(style.id);
  const setColored = (id: string, colored: boolean) =>
    setColoredLayers((current) => {
      const next = new Set(current);
      if (colored) next.add(id);
      else next.delete(id);
      return next;
    });
  // Clases ocultas en el mapa de las capas que se filtran desde su leyenda (centrales por tipo).
  const [hiddenClasses, setHiddenClasses] = useState<Record<string, readonly string[]>>({});
  const hiddenClassesOf = (style: RiskLayerStyle) => hiddenClasses[style.id] ?? [];
  const toggleClass = (id: string, label: string) =>
    setHiddenClasses((current) => {
      const hidden = current[id] ?? [];
      return { ...current, [id]: hidden.includes(label) ? hidden.filter((item) => item !== label) : [...hidden, label] };
    });
  const [layerOpacity, setLayerOpacity] = useState<Record<string, number>>({});
  const opacityOfLayer = (id: string) => layerOpacity[id] ?? 1;
  const setOpacityOfLayer = (id: string, value: number) => setLayerOpacity((current) => ({ ...current, [id]: value }));
  // Los cierres viales se dibujan con su pestaña abierta, salvo que se apaguen.
  const [showClosuresOnMap, setShowClosuresOnMap] = useState(true);
  // Igual para los eventos críticos y las parroquias en alerta: se quitan del mapa sin cerrar su panel.
  const [showEventsOnMap, setShowEventsOnMap] = useState(true);
  const [showParishesOnMap, setShowParishesOnMap] = useState(true);
  const periodOf = (style: RiskLayerStyle) => (style.id in riskPeriods ? riskPeriods[style.id] : (style.period?.defaultDays ?? null));
  /** Estado de la capa con sus datos ya filtrados (su parte y su periodo). */
  const riskViewState = (style: RiskLayerStyle) => {
    const state = riskLayerState(riskDataId(style));
    return state.data ? { ...state, data: riskLayerView(style, state.data, periodOf(style)) } : state;
  };
  // Componente elegido en la barra superior: el panel de capas muestra solo sus capas,
  // pero las encendidas de los demás siguen en el mapa (así se cruza la información).
  const [riskTab, setRiskTab] = useState<RiskComponentId>(DEFAULT_RISK_COMPONENT);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);

  // Escritorio: capas abierto; eventos abierto solo si hay alguno en el periodo
  // inicial (últimas 24 h), si no queda minimizado en su botón. Móvil: una hoja
  // a la vez, cerradas al inicio.
  const [eventsExpanded, setEventsExpanded] = useState(false);
  const [eventFilters, setEventFilters] = useState<EventFilters>(DEFAULT_EVENT_FILTERS);
  // Índice de preparación provincial (pestaña Preparación): viene en el mismo análisis, y se pide al encenderlo.
  const [showPreparedness, setShowPreparedness] = useState(false);
  const [showProvincialRoads, setShowProvincialRoads] = useState(false);
  const cantonAnalysis = useCantonAnalysis(eventsTab === "analysis" || summaryOpen || showPreparedness);
  const provinceGeometries = useProvinceGeometries(showPreparedness);
  const [selectedParish, setSelectedParish] = useState<ParishAlert | null>(null);
  // Filtros de la alerta: la lista y el mapa muestran las mismas parroquias.
  const [parishFilters, setParishFilters] = useState<ParishFilters>(DEFAULT_PARISH_FILTERS);
  // Solo lo de las provincias elegidas: la lista, el mapa y el resumen.
  const analysisSnapshot = useMemo(() => {
    const snapshot = cantonAnalysis.snapshot;
    if (!snapshot || selectedProvinces.length === 0) return snapshot;
    return {
      ...snapshot,
      parishes: snapshot.parishes?.filter((parish) => isInSelectedProvinces(parish.province, selectedProvinces)),
      cantons: snapshot.cantons.filter((canton) => isInSelectedProvinces(canton.province, selectedProvinces)),
    };
  }, [cantonAnalysis.snapshot, selectedProvinces]);
  const alertSnapshot = eventsTab === "analysis" ? analysisSnapshot : null;
  const parishAlerts = useMemo(
    () => (alertSnapshot ? filterParishes(alertSnapshot.parishes ?? [], parishFilters) : null),
    [alertSnapshot, parishFilters],
  );
  const parishWindowsLabel = parishFilters.window ? `Próximas ${parishFilters.window.replace("h", " h")}` : "Próximas 3, 6, 12 y 24 h";
  // Cierres viales: los filtros del panel se aplican también a lo que se dibuja en el mapa.
  const [closureFilters, setClosureFilters] = useState<ClosureFilters>(DEFAULT_CLOSURE_FILTERS);
  const closuresState = riskLayerState(ROAD_CLOSURES_LAYER_ID);
  const closuresData = useMemo(
    () => (closuresState.data ? layerInProvinces(closuresState.data, selectedProvinces) : null),
    [closuresState.data, selectedProvinces],
  );
  // Referencia de "hace X días": la hora de la descarga (no el reloj), para no leerlo en cada render.
  const closuresNow = Date.parse(closuresState.data?.fetchedAt ?? data.eventsFeed.fetchedAt);
  const actionStates = ACTION_LAYER_IDS.map((id) => riskLayerState(id));
  const timeline = showTimeline ? timelineActions(Object.fromEntries(ACTION_LAYER_IDS.map((id, i) => [id, actionStates[i].data]))) : [];

  const { events, fetchedAt, error: eventsError } = data.eventsFeed;
  // Los filtros se aplican a la lista y a los marcadores del mapa por igual.
  const scopedEvents = useMemo(
    () => (selectedProvinces.length ? events.filter((event) => isInSelectedProvinces(event.province, selectedProvinces)) : events),
    [events, selectedProvinces],
  );
  const filteredEvents = useMemo(() => filterEvents(scopedEvents, eventFilters, fetchedAt), [scopedEvents, eventFilters, fetchedAt]);
  const criticalCount = events.filter((event) => event.severity === "critical").length;
  const forecastAvailable = data.rain?.days.some((item) => item.day === forecastDay && item.available) ?? false;
  const forecastDayImage = useRainImage<DailyRainForecast>(
    showRain && !forecastHours && forecastAvailable ? `/rain-forecast/days/${forecastDay}` : null,
    data.rain?.run ?? null,
  );
  // La ventana avanza con cada bloque de 3 h, aunque la corrida sea la misma.
  const forecastWindow = useRainImage<WindowRainForecast>(
    showRain && forecastHours ? `/rain-forecast/windows/${forecastHours}` : null,
    data.rain?.run ? `${data.rain.run}:${forecastBlock}` : null,
  );
  const forecast = forecastHours ? forecastWindow : forecastDayImage;
  type RainImageData = NonNullable<typeof forecastWindow.data> | NonNullable<typeof forecastDayImage.data>;
  const forecastLabel = forecastHours ? `en las próximas ${forecastHours} h` : FORECAST_DAY_LABELS[forecastDay].range;
  // Mientras carga la ventana o el día siguiente, se sigue mostrando la imagen anterior
  // (sin dejar el mapa en blanco): la nueva aparece encima con un fundido (ver AccumulatedRainLayer).
  const [heldRain, setHeldRain] = useState<RainImageData | null>(null);
  if (forecast.data && forecast.data !== heldRain) setHeldRain(forecast.data);
  if (!showRain && heldRain) setHeldRain(null);
  const shownRain = showRain ? (forecast.data ?? heldRain) : null;
  const rainForecast: RainForecastLayer | null = shownRain
    ? {
        data: shownRain,
        attribution: data.rain?.attribution ?? "",
        label: forecastLabel,
        valuePath: forecastHours ? `/rain-forecast/windows/${forecastHours}/value` : `/rain-forecast/days/${forecastDay}/value`,
      }
    : null;

  // Lluvia observada: el backend suma las horas del satélite hasta la última disponible.
  const observedStatus = data.observedRain?.products.find((product) => product.key === observedProduct);
  const observedAvailable = observedStatus?.windows.some((item) => item.hours === observedHours && item.available) ?? false;
  const observed = useRainImage<ObservedAccumulatedRain>(
    showObservedRain && observedAvailable ? `/observed-rain/${observedProduct}/accumulated/${observedHours}` : null,
    // La última hora con datos: cuando llega una nueva, se vuelve a pedir el acumulado.
    observedStatus?.latest ?? null,
  );
  const observedRain = observed.data ? { data: observed.data, attribution: observedStatus?.attribution ?? "" } : null;
  const selectedRiverId = riverTarget?.kind === "river" ? riverTarget.river.riverId : null;

  // Leyenda de lluvia: aparece cuando hay alguna capa de lluvia visible en el mapa.
  const rainSources = [
    rainForecast && { layerId: RAIN_FORECAST_LEGEND_LAYER, label: `Pronóstico ${forecastLabel}` },
    observedRain && {
      layerId: observedRainLegendLayer(observedProduct),
      label: `Satélite ${observedStatus?.name ?? ""} ${observedHours} h`,
    },
  ].filter((source) => source !== null);
  const rainLegends = useRainLegends(rainSources.map((source) => source.layerId));

  // Vuelve a pedir los datos al servidor cada cierto tiempo, sin recargar la página.
  useEffect(() => {
    const interval = setInterval(() => router.refresh(), DATA_REFRESH_MS);
    return () => clearInterval(interval);
  }, [router]);

  // Capas encendidas de todos los componentes: se superponen en el mapa y se listan en "En el mapa".
  const activeLayers: ActiveLayer[] = [
    showRain && { key: "rain", label: "Pronóstico de lluvia", component: "amenaza" as const, turnOff: () => setShowRain(false) },
    showObservedRain && { key: "observed", label: "Lluvia observada", component: "amenaza" as const, turnOff: () => setShowObservedRain(false) },
    showStations && { key: "stations", label: "Lluvia en estaciones", component: "amenaza" as const, turnOff: () => setShowStations(false) },
    layers.riverNetwork && { key: "riverNetwork", label: "Red de ríos", component: "amenaza" as const, turnOff: () => toggleLayer("riverNetwork", false) },
    layers.riverAlerts && { key: "riverAlerts", label: "Alertas por caudal", component: "amenaza" as const, turnOff: () => toggleLayer("riverAlerts", false) },
    layers.flashFloods && { key: "flashFloods", label: "Crecidas repentinas", component: "amenaza" as const, turnOff: () => toggleLayer("flashFloods", false) },
    layers.watersheds && { key: "watersheds", label: "Cuencas hidrográficas", component: "amenaza" as const, turnOff: () => toggleLayer("watersheds", false) },
    showSea && { key: "sea", label: "Temperatura del mar", component: "amenaza" as const, turnOff: () => setShowSea(false) },
    showImerg && { key: "imerg", label: "Lluvia IMERG", component: "amenaza" as const, turnOff: () => setShowImerg(false) },
    showProvincialRoads && {
      key: "provincialRoads",
      label: "Red vial provincial",
      component: "exposicion" as const,
      turnOff: () => setShowProvincialRoads(false),
    },
    showPreparedness && {
      key: "preparedness",
      label: "Índice de preparación",
      component: "preparacion" as const,
      turnOff: () => setShowPreparedness(false),
    },
    ...RISK_LAYER_STYLES.filter((layer) => riskLayersOn.has(layer.id)).map((layer) => ({
      key: `risk:${layer.id}`,
      label: layer.title,
      component: layer.component,
      turnOff: () => toggleRiskLayer(layer.id, false),
    })),
  ].filter((layer) => layer !== false);
  // Se dibujan en el orden del catálogo, con los datos ya recibidos.
  const visibleRiskLayers = RISK_LAYER_STYLES.flatMap((style): (VisibleRiskLayer & { opacity?: number })[] => {
    // Los cierres viales: solo con su pestaña abierta, y los mismos reportes que su lista.
    if (style.id === ROAD_CLOSURES_LAYER_ID) {
      const data = eventsTab === "closures" && showClosuresOnMap ? closuresData : null;
      if (!data) return [];
      const features = closuresForMap(data.features, closureFilters);
      return [{ style, data: { ...data, features, view: `closures:${JSON.stringify(closureFilters)}` } }];
    }
    const data = riskLayersOn.has(style.id) ? riskViewState(style).data : null;
    if (!data) return [];
    const inProvince = layerInProvinces(data, selectedProvinces);
    // Sin las clases que se ocultaron desde la leyenda (p. ej. un tipo de central).
    const hidden = hiddenClassesOf(style);
    const shown = hidden.length
      ? { ...inProvince, features: inProvince.features.filter((feature) => !hidden.includes(riskClassOf(style, feature)?.label ?? "")), view: `${inProvince.view ?? ""}|sin:${hidden.join(",")}` }
      : inProvince;
    return [{ style: styleForMap(style, isColored(style)), data: shown, opacity: opacityOfLayer(style.id) }];
  });
  // Panel de detalle al tocar una entidad de esas capas.
  // Los cierres viales no se encienden como capa: se ven con su pestaña abierta.
  const featureDetail = useFeatureDetail([...riskLayersOn, ...(eventsTab === "closures" && showClosuresOnMap ? [ROAD_CLOSURES_LAYER_ID] : [])], visibleRiskLayers);
  const activeCounts = Object.fromEntries(
    RISK_COMPONENTS.map((item) => [item.id, activeLayers.filter((layer) => layer.component === item.id).length]),
  ) as Record<RiskComponentId, number>;

  const openDesktopPanel = (panel: PanelId) => setDesktopPanels((current) => ({ ...current, [panel]: true }));

  const closePanel = (panel: PanelId) => {
    setDesktopPanels((current) => ({ ...current, [panel]: false }));
    setMobileSheet(null);
  };

  /** Desde tabletas el resumen corre el mapa; en el celular se abre encima (y tapa las hojas, y ellas a él). */
  const isWide = () => window.matchMedia("(min-width: 768px)").matches;
  /** En pantallas chicas solo cabe un panel a la vez: abrir una hoja o un detalle cierra el resumen. */
  const closeSummaryIfNarrow = () => {
    if (!isWide()) setSummaryExpanded(false);
  };
  /** Abrir el resumen en pantallas chicas cierra lo demás (hojas, detalle, río), por lo mismo. */
  const setSummaryOpen = (open: boolean) => {
    setSummaryExpanded(open);
    if (open && !isWide()) {
      setMobileSheet(null);
      setRiverTarget(null);
      featureDetail.close();
    }
  };

  const openMobileSheet = (panel: PanelId) => {
    // En móvil solo cabe una hoja a la vez: abrir otra cierra la del río, la del detalle y el resumen.
    closeSummaryIfNarrow();
    setRiverTarget(null);
    featureDetail.close();
    setMobileSheet(panel);
  };

  /** Elegir un componente en la barra superior abre el panel de capas con sus capas. */
  const selectRiskComponent = (component: RiskComponentId) => {
    setRiskTab(component);
    if (window.matchMedia("(min-width: 1024px)").matches) openDesktopPanel("layers");
    else openMobileSheet("layers");
  };
  const riskComponent = RISK_COMPONENTS.find((item) => item.id === riskTab) ?? RISK_COMPONENTS[0];
  const RiskIcon = RISK_COMPONENT_ICONS[riskComponent.id];

  const showRiver = (target: RiverTarget) => {
    closeSummaryIfNarrow();
    featureDetail.close();
    setRiverTarget(target);
    setMobileSheet(null);
  };

  const toggleLayer = (layer: FloodLayerId, enabled: boolean) =>
    setLayers((current) => ({ ...current, [layer]: enabled }));

  const toggleRiskLayer = (id: string, enabled: boolean) =>
    setRiskLayersOn((current) => {
      const next = new Set(current);
      if (enabled) next.add(id);
      else next.delete(id);
      return next;
    });

  /**
   * "Ver en el mapa" de una acción de la línea de tiempo: se cierra la ventana, se
   * enciende su capa y se abre su detalle (con todas sus fotos), acercando el mapa.
   */
  const showActionOnMap = (action: TimelineAction) => {
    const style = RISK_LAYER_STYLES.find((item) => item.id === action.layerId);
    const data = riskLayerState(action.layerId).data;
    if (!style || !data) return;
    setShowTimeline(false);
    toggleRiskLayer(action.layerId, true);
    setRiverTarget(null);
    setMobileSheet(null);
    closeSummaryIfNarrow();
    featureDetail.open([{ key: action.key, style, data, feature: action.feature, pinned: true }]);
    featureDetail.zoomToSelected();
  };


  /** Un reporte de la lista de cierres: se acerca el mapa y se abre su ficha completa. */
  const selectClosure = (feature: RiskFeature) => {
    const style = RISK_LAYER_STYLES.find((item) => item.id === ROAD_CLOSURES_LAYER_ID);
    if (!style || !closuresState.data) return;
    setRiverTarget(null);
    setMobileSheet(null);
    closeSummaryIfNarrow();
    featureDetail.open([{ key: `${ROAD_CLOSURES_LAYER_ID}:${feature.id}`, style, data: closuresState.data, feature }]);
    featureDetail.zoomToSelected();
  };

  const selectEvent = (id: string) => {
    setSelectedEventId(id);
    setFocusRequest((n) => n + 1);
    // En móvil se cierra la hoja para que se vea el mapa centrado en el evento.
    setMobileSheet(null);
  };

  /**
   * Elegir las provincias (ninguna = todo el país). Con una sola, también la toman los
   * filtros de cada panel; con varias, los paneles ya reciben solo lo de ellas y sus
   * filtros quedan en "todas" (para elegir una de ellas ahí).
   */
  const selectProvinces = (picked: ProvinceFeature[]) => {
    setSelectedProvinces(picked);
    if (picked.length === 0) setAddingProvinces(false);
    const name = picked.length === 1 ? placeName(picked[0].name) : null;
    setEventFilters((current) => ({ ...current, province: name }));
    setClosureFilters((current) => ({ ...current, province: name ?? "" }));
    setParishFilters((current) => ({ ...current, province: name ?? "" }));
  };
  const selectProvince = (picked: ProvinceFeature | null) => selectProvinces(picked ? [picked] : []);
  /** Agrega la provincia a las elegidas, o la quita si ya estaba. */
  const toggleProvince = (picked: ProvinceFeature) =>
    selectProvinces(
      selectedProvinces.some((item) => item.key === picked.key)
        ? selectedProvinces.filter((item) => item.key !== picked.key)
        : [...selectedProvinces, picked],
    );
  // Las alertas por caudal de las provincias elegidas (las demás capas se filtran en visibleRiskLayers).
  const mapData = anyProvince
    ? {
        ...data,
        riverAlerts: data.riverAlerts && { ...data.riverAlerts, alerts: data.riverAlerts.alerts.filter((alert) => isInSelectedProvinces(alert.province, selectedProvinces)) },
        // Una zona de crecidas cuenta si algún vértice cae en la provincia.
        floodHub: data.floodHub && {
          ...data.floodHub,
          flashFloods:
            data.floodHub.flashFloods?.filter((area) =>
              (area.geometry.coordinates as unknown as number[][][][]).some((polygon) => polygon[0].some(([lng, lat]) => isPointInProvinces(selectedProvinces, { lat, lng }))),
            ) ?? null,
        },
      }
    : data;
  // Cifras del resumen, de la provincia elegida o de todo el país.
  const layerCount = (id: string) => {
    const style = RISK_LAYER_STYLES.find((item) => item.id === id);
    const layerData = style ? riskViewState(style).data : null;
    return style && layerData ? { style, features: layerInProvinces(layerData, selectedProvinces).features } : null;
  };
  const periodNote = (id: string) => {
    const style = RISK_LAYER_STYLES.find((item) => item.id === id);
    const days = style ? periodOf(style) : null;
    return days ? `últimos ${riskPeriodLabel(days)}` : "todas";
  };
  const preventive = layerCount(ACTION_LAYER_IDS[0]);
  const response = layerCount(ACTION_LAYER_IDS[1]);
  const bridges = layerCount(BRIDGES_LAYER_ID);
  const closureFeatures = closuresData?.features ?? null;
  const forecastParishes = analysisSnapshot?.parishes ?? null;
  const strongest = forecastParishes?.reduce<ParishAlert | null>((best, parish) => ((parish.forecast.mm24h ?? -1) > (best?.forecast.mm24h ?? -1) ? parish : best), null);
  // Para el ranking de provincias (solo se ve con todo el país: los eventos ya son los de todas).
  const countryClosures = closuresState.data?.features ?? null;
  const isFullClosure = (feature: RiskFeature) => conditionOf(feature)?.label === "Cierre total";
  const riverReaches = mapData.riverAlerts?.alerts.filter((alert) => !alert.persistent && alertLevelForDay(alert, alertDayIndex) > 0) ?? null;
  const scopeCantons = analysisSnapshot?.cantons ?? null;
  const rankValues =
    rankIndicator === "closures" && !countryClosures
      ? null
      : provinceValues(rankIndicator, { events: filteredEvents, openClosures: countryClosures?.filter((feature) => !isClosed(feature)) ?? null });
  const realProvinces = provinces?.filter((item) => item.key !== "zona no delimitada") ?? null;
  const powerPlants = layerCount(POWER_PLANTS_LAYER_ID);
  const summary: ProvinceSummary = {
    headline: {
      here: headlineFigures(filteredEvents, closureFeatures, isClosed, isFullClosure, forecastParishes),
      eventsPeriod: EVENT_PERIODS.find((period) => period.value === eventFilters.period)?.label.toLowerCase() ?? "",
    },
    events: {
      total: filteredEvents.length,
      bySeverity: Object.fromEntries(SEVERITY_ORDER.map((severity) => [severity, filteredEvents.filter((event) => event.severity === severity).length])) as Record<EventSeverity, number>,
      period: EVENT_PERIODS.find((period) => period.value === eventFilters.period)?.label.toLowerCase() ?? "",
    },
    forecast: forecastParishes && {
      counts: Object.fromEntries((["red", "orange", "yellow", "green"] as const).map((level) => [level, forecastParishes.filter((parish) => parish.semaphore === level).length])) as Record<Semaphore, number>,
      max: strongest && strongest.forecast.mm24h !== null ? { mm: strongest.forecast.mm24h, parish: strongest.name } : null,
    },
    // Tramos del modelo (no ríos: un río tiene muchos), sin los que tienen alerta casi todos los días (el modelo los sobrestima).
    rivers: riverReaches && { count: riverReaches.length, major: riverReaches.filter((alert) => alertLevelForDay(alert, alertDayIndex) >= 5).length },
    totals: scopeCantons && cantonTotals(scopeCantons),
    bridges: bridges && { count: bridges.features.length, good: bridges.features.filter((feature) => riskClassOf(bridges.style, feature)?.label === "Bueno").length },
    powerPlants: powerPlants?.features.length ?? null,
    preventive: preventive && { count: preventive.features.length, period: periodNote(ACTION_LAYER_IDS[0]) },
    response: response && { count: response.features.length, period: periodNote(ACTION_LAYER_IDS[1]) },
    closures: closureFeatures && {
      open: closureFeatures.filter((feature) => !isClosed(feature)).length,
      full: closureFeatures.filter((feature) => !isClosed(feature) && isFullClosure(feature)).length,
      closed: closureFeatures.filter(isClosed).length,
    },
  };
  /** Si lo de un cuadro del resumen ya está a la vista: su pestaña abierta o su capa encendida. */
  const isSummaryTargetActive = (target: SummaryTarget) => {
    if (target === "events" || target === "closures" || target === "analysis") return eventsTab === target && (desktopPanels.events || mobileSheet === "events");
    if (target === "rivers") return layers.riverAlerts;
    return riskLayersOn.has(SUMMARY_LAYERS[target]);
  };
  /** Cada cuadro del resumen es un interruptor: abre su pestaña o enciende su capa, y si ya estaba, lo quita. */
  const openSummaryTarget = (target: SummaryTarget) => {
    const active = isSummaryTargetActive(target);
    if (target === "events" || target === "closures" || target === "analysis") {
      if (active) {
        closePanel("events");
        return;
      }
      // Sin cierres abiertos pero con ya habilitados: la lista va a "Todos", donde están.
      if (target === "closures" && summary.closures && summary.closures.open === 0 && summary.closures.closed > 0) {
        setClosureFilters((current) => ({ ...current, view: "all", showClosed: true }));
      }
      setEventsTab(target);
      if (window.matchMedia("(min-width: 1024px)").matches) openDesktopPanel("events");
      else openMobileSheet("events");
    } else {
      if (target === "rivers") toggleLayer("riverAlerts", !active);
      else toggleRiskLayer(SUMMARY_LAYERS[target], !active);
      // En pantallas chicas el resumen tapa el mapa: al encender una capa se cierra para verla.
      if (!active) closeSummaryIfNarrow();
    }
  };
  // Animación: recorre las ventanas (3 → 24 h) o los días de la corrida (24 → 72 h), según lo que esté elegido.
  const rainMode: RainAnimationMode = forecastHours !== null ? "hours" : "days";
  const rainSteps: RainStep[] =
    rainMode === "hours"
      ? FORECAST_WINDOW_HOURS.map((hours) => ({ kind: "hours" as const, hours }))
      : FORECAST_DAYS.filter((day) => data.rain?.days.find((item) => item.day === day)?.available).map((day) => ({ kind: "day" as const, day }));
  const currentRainStep = forecastHours !== null ? `h${forecastHours}` : `d${forecastDay}`;
  // El paso actual ya dibujado (datos e imagen cargados): la animación avanza y la descarga captura recién ahí.
  const rainStepReady =
    showRain &&
    !rainLoading &&
    (forecastHours !== null
      ? forecastWindow.data?.hours === forecastHours && !forecastWindow.isLoading
      : forecastDayImage.data?.day === forecastDay && !forecastDayImage.isLoading)
      ? currentRainStep
      : null;
  const applyRainStep = (step: RainStep) => {
    if (step.kind === "hours") setForecastHours(step.hours);
    else {
      setForecastHours(null);
      setForecastDay(step.day);
    }
  };
  const nextRainStep = () => {
    const index = rainSteps.findIndex((step) => stepKey(step) === currentRainStep);
    return rainSteps[(index + 1) % rainSteps.length];
  };
  useEffect(() => {
    if (!animatingRain || rainStepReady === null || rainExport || rainSteps.length < 2) return;
    const timer = setTimeout(() => applyRainStep(nextRainStep()), RAIN_ANIMATION_STEP_MS);
    return () => clearTimeout(timer);
    // Avanza cuando el paso actual terminó de dibujarse.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animatingRain, rainStepReady, rainExport]);
  // Al animar (o descargar) se piden de una vez todos los pasos: así no hay esperas entre uno y otro.
  const prefetchRainSteps = () => {
    for (const step of rainSteps) {
      if (step.kind === "hours") {
        if (data.rain?.run) prefetchRainImage(`/rain-forecast/windows/${step.hours}`, `${data.rain.run}:${forecastBlock}`);
      } else if (data.rain?.run) prefetchRainImage(`/rain-forecast/days/${step.day}`, data.rain.run);
    }
  };
  const toggleRainAnimation = () => {
    if (!animatingRain) prefetchRainSteps();
    setAnimatingRain(!animatingRain);
  };

  /** Lo que va en una imagen del mapa además del mapa: capas encendidas, leyenda y título (provincia). */
  const captureContent = () => {
    const drawnRiskIds = new Set(visibleRiskLayers.map((layer) => layer.style.id));
    return {
      layers: [
        ...activeLayers.map((layer) => layer.label),
        ...(eventsTab === "events" && showEventsOnMap ? ["Eventos críticos (SNGR)"] : []),
        ...(eventsTab === "analysis" && showParishesOnMap ? ["Alerta de inundación por parroquia"] : []),
        ...(eventsTab === "closures" && showClosuresOnMap ? ["Cierres viales (MIT)"] : []),
      ],
      // Qué es cada color y símbolo de lo dibujado, para quien vea la imagen sin el panel.
      legend: buildCaptureLegend({
        // Con lo dibujado en el mapa en este momento (si hay provincia, solo lo de ella): así salen las cantidades.
        riskLayers: RISK_LAYER_STYLES.filter((style) => drawnRiskIds.has(style.id)).map((style) => ({
          style,
          colored: isColored(style),
          hidden: hiddenClassesOf(style),
          features: visibleRiskLayers.find((layer) => layer.style.id === style.id)?.data.features ?? [],
        })),
        events:
          eventsTab === "events" && showEventsOnMap
            ? filteredEvents.reduce<Partial<Record<EventSeverity, number>>>((acc, event) => ({ ...acc, [event.severity]: (acc[event.severity] ?? 0) + 1 }), {})
            : {},
        parishes:
          eventsTab === "analysis" && showParishesOnMap && parishAlerts
            ? {
                levels: (["red", "orange", "yellow", "green"] as const).filter((level) => parishFilters.levels.includes(level)),
                counts: parishAlerts.listed.reduce<Partial<Record<Semaphore, number>>>((acc, parish) => ({ ...acc, [parish.semaphore]: (acc[parish.semaphore] ?? 0) + 1 }), {}),
              }
            : null,
        rain: rainLegends.map((legend) => ({
          title: `Lluvia · ${rainSources.find((source) => source.layerId === legend.id)?.label ?? ""}`.trim(),
          legend,
        })),
        sea: showSea && data.seaTemperature ? data.seaTemperature.legend : null,
        imerg: showImerg,
        stations: showStations,
        riverNetwork: layers.riverNetwork,
        riverAlerts:
          layers.riverAlerts && mapData.riverAlerts
            ? mapData.riverAlerts.alerts.reduce((acc, alert) => {
                const level = alertLevelForDay(alert, alertDayIndex);
                return level > 0 ? acc.set(level, (acc.get(level) ?? 0) + 1) : acc;
              }, new Map<number, number>())
            : null,
        flashFloods:
          layers.flashFloods && mapData.floodHub?.flashFloods?.length
            ? mapData.floodHub.flashFloods.reduce<Partial<Record<FlashFloodLikelihood, number>>>((acc, area) => ({ ...acc, [area.likelihood]: (acc[area.likelihood] ?? 0) + 1 }), {})
            : null,
        watersheds: layers.watersheds,
        preparedness: showPreparedness,
        provincialRoads: showProvincialRoads,
        shading:
          shadeProvinces && !anyProvince
            ? { label: RANK_INDICATORS.find((item) => item.id === rankIndicator)?.unit ?? "", colors: SHADING_COLORS }
            : null,
      }),
      title: scopeTitle(selectedProvinces),
    };
  };
  // Lo último de cada render: la descarga de la animación lo lee entre cuadros (con los datos de esa ventana ya cargados).
  const captureContentRef = useRef(captureContent);
  const rainStepReadyRef = useRef<string | null>(null);
  const rainPeriodRef = useRef<{ from: string; to: string } | null>(null);
  useEffect(() => {
    captureContentRef.current = captureContent;
    rainStepReadyRef.current = rainStepReady;
    rainPeriodRef.current = forecast.data;
  });

  /** Una imagen por paso (ventanas 3 → 24 h o días 24 → 72 h), con su leyenda y su periodo, y las descarga como GIF con fundidos. */
  const exportRainAnimation = async () => {
    const area = mapAreaRef.current;
    const map = mapRef.current;
    if (!area || !map || rainExport || rainSteps.length === 0) return;
    const previousHours = forecastHours;
    const previousDay = forecastDay;
    const steps = rainSteps;
    setAnimatingRain(false);
    prefetchRainSteps();
    setRainExport({ done: 0, total: steps.length });
    try {
      const frames: RenderedMapImage[] = [];
      for (const step of steps) {
        applyRainStep(step);
        await waitUntil(() => rainStepReadyRef.current === stepKey(step), 45_000);
        // Que termine el fundido de la imagen nueva y carguen las teselas.
        await new Promise((resolve) => setTimeout(resolve, RAIN_FADE_MS + 150));
        await tilesLoaded(map);
        const content = captureContentRef.current();
        const period = rainPeriodRef.current;
        const when = period ? ` (${formatDateTime(period.from)} – ${formatDateTime(period.to)})` : "";
        const what = step.kind === "hours" ? `en las próximas ${step.hours} h` : FORECAST_DAY_LABELS[step.day].range;
        frames.push(await renderMapImageWithLayout(area, { ...content, title: `${content.title} · lluvia ${what}${when}`, north: northOf(map), scale: 1 }));
        setRainExport({ done: frames.length, total: steps.length });
      }
      const name = rainMode === "hours" ? "3-6-12-24h" : "24-48-72h";
      await downloadGif(frames, { holdMs: RAIN_GIF_HOLD_MS, fadeFrames: RAIN_GIF_FADE_FRAMES, fadeFrameMs: RAIN_GIF_FADE_FRAME_MS }, `sati-lluvia-${name}-${captureStamp()}.gif`);
    } catch (error) {
      window.alert(`No se pudo generar la animación: ${(error as Error).message}`);
    } finally {
      setRainExport(null);
      setForecastDay(previousDay);
      setForecastHours(previousHours);
    }
  };

  return (
    <div className="flex size-full flex-col">
      <RiskComponentBar value={riskTab} onSelect={selectRiskComponent} activeCounts={activeCounts} onOpenTimeline={() => openTimeline()} onOpenMethodology={openSat} />
      {/* El mapa y todo lo que flota sobre él se ubican respecto de esta área, debajo de la barra. */}
      {/* El resumen, a un lado del mapa: desplegado, en pantallas grandes corre el mapa (no lo tapa). */}
      <div className="flex min-h-0 flex-1">
        <SummarySidebar
          expanded={summaryExpanded}
          onExpandedChange={setSummaryOpen}
          title="Resumen"
          subtitle={anyProvince ? scopeTitle(selectedProvinces) : "Todo el país"}
        >
            <ProvinceSummaryPanel
              provinces={provinces}
              selected={selectedProvinces}
              onSelect={selectProvinces}
              summary={summary}
              onOpen={openSummaryTarget}
              isActive={isSummaryTargetActive}
              ranking={{
                indicator: rankIndicator,
                onIndicatorChange: setRankIndicator,
                rows: rankValues && realProvinces ? rankProvinces(rankValues, realProvinces) : null,
                shadeMap: shadeProvinces,
                onShadeMapChange: setShadeProvinces,
              }}
            />
        </SummarySidebar>
      {/* Con la ficha de una parroquia abierta, en pantallas chicas lo que flota sobre el mapa se aparta (como con los globos). */}
      <div ref={mapAreaRef} data-map-card={selectedParish ? "" : undefined} className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
        <FloodMap
          data={mapData}
          provinces={provinces}
          selectedProvinces={selectedProvinces}
          addingProvinces={addingProvinces}
          onAddingProvincesChange={setAddingProvinces}
          onRemoveProvince={(removed) => selectProvinces(selectedProvinces.filter((item) => item.key !== removed.key))}
          onPickProvince={(picked) => {
            // Agregando: se suma (o se quita) sin cambiar lo demás.
            if (addingProvinces) {
              toggleProvince(picked);
              return;
            }
            selectProvince(picked);
            // Desde tabletas el resumen corre el mapa; en el celular lo taparía: ahí se abre con "Resumen" en la barra de la provincia.
            if (isWide()) setSummaryExpanded(true);
          }}
          onOpenSummary={() => setSummaryOpen(true)}
          // Con la alerta de inundación abierta, el mapa muestra solo sus parroquias (sin los eventos de la SNGR).
          visibleEvents={eventsTab === "events" && showEventsOnMap ? filteredEvents : []}
          layers={layers}
          rainForecast={rainForecast}
          observedRain={observedRain}
          seaTemperature={showSea ? data.seaTemperature : null}
          weatherStations={
            showStations && stations.snapshot
              ? anyProvince
                ? { ...stations.snapshot, stations: stations.snapshot.stations.filter((station) => isPointInProvinces(selectedProvinces, station)) }
                : stations.snapshot
              : null
          }
          riskLayers={visibleRiskLayers}
          onRiskFeaturesSelect={(hits) => {
            // Un solo detalle a la vez: se cierran el del río y la hoja móvil.
            setRiverTarget(null);
            setMobileSheet(null);
            closeSummaryIfNarrow();
            featureDetail.open(hits);
          }}
          selectedRiskFeature={featureDetail.selected}
          riskFeatureZoomRequest={featureDetail.zoomRequest}
          showImerg={showImerg}
          parishAlerts={showParishesOnMap ? (parishAlerts?.listed ?? null) : null}
          // Con el nivel de la ventana elegida, como en la lista.
          selectedParish={eventsTab === "analysis" ? (parishAlerts?.all.find((parish) => parish.code === selectedParish?.code) ?? selectedParish) : null}
          provincePreparedness={
            showPreparedness && cantonAnalysis.snapshot?.provinces && provinceGeometries
              ? { provinces: cantonAnalysis.snapshot.provinces, geometries: provinceGeometries }
              : null
          }
          onParishClick={(parish) => {
            // La ficha está en el panel de la alerta: se abre si estaba cerrado.
            setSelectedParish(parish);
            if (window.matchMedia("(min-width: 1024px)").matches) openDesktopPanel("events");
            else openMobileSheet("events");
          }}
          opacity={opacity}
          onRainLoadingChange={setRainLoading}
          onObservedRainLoadingChange={setObservedRainLoading}
          onSeaLoadingChange={setSeaLoading}
          alertDayIndex={alertDayIndex}
          selectedRiverId={selectedRiverId}
          onSelectRiver={(river: SelectedRiver) => showRiver({ kind: "river", river })}
          onRiverLookup={(lat, lng) => showRiver({ kind: "point", lat, lng })}
          selectedEventId={selectedEventId}
          focusRequest={focusRequest}
          onSelectEvent={selectEvent}
          provinceBarSlot={provinceBarSlot}
          layerOpacity={opacityOfLayer}
          provincialRoads={showProvincialRoads}
          galapagosSlot={galapagosSlot}
          onCapture={async (north) => {
            if (!mapAreaRef.current) return;
            try {
              const content = captureContent();
              await captureMap(mapAreaRef.current, content.layers, content.legend, content.title, north);
            } catch (error) {
              window.alert(`No se pudo capturar la imagen: ${(error as Error).message}`);
            }
          }}
          onMapReady={(map) => {
            mapRef.current = map;
          }}
          provinceShading={shadeProvinces && !anyProvince ? rankValues : null}
          // Acercarse a la provincia de un punto (o del panel) la elige: la barra, el resumen y las capas dicen lo mismo.
          // Volver a todo Ecuador (alejando el mapa) la quita y cierra el resumen, como el botón.
          onProvinceFocus={(focused) => {
            // Con varias elegidas (o agregando) el mapa se mueve entre ellas: solo "Ver todo Ecuador" las quita.
            if (addingProvinces) return;
            if (focused) {
              if (!selectedProvinces.some((item) => item.key === focused.key)) selectProvince(focused);
            } else if (selectedProvinces.length === 1) {
              setSummaryExpanded(false);
              selectProvince(null);
            }
          }}
          onGoHome={() => {
            // De una provincia a todo Ecuador: el resumen se cierra (se vuelve a abrir con su botón).
            if (anyProvince) setSummaryExpanded(false);
            selectProvince(null);
            featureDetail.close();
            setSelectedParish(null);
            setSelectedEventId(null);
            setRiverTarget(null);
          }}
          // Solo si sigue siendo ese: elegir otro evento también cierra el popup anterior.
          onDeselectEvent={(id) => setSelectedEventId((current) => (current === id ? null : current))}
        />
        {/* Junto a los controles, una debajo de la otra: la provincia a la que se acercó (ver ProvinceFocusBar) y las leyendas de las capas visibles. */}
        {/* Un nivel por debajo de los controles del mapa: el menú del mapa base se abre encima de esta columna. */}
        <div className="absolute top-4 left-16 z-999 flex max-w-[calc(100%-5rem)] flex-col items-start gap-2">
          {/* La barra de la provincia y las leyendas quedan siempre a la vista (volver a todo Ecuador; qué es cada color); con un globo o una ficha abiertos solo se aparta Galápagos. */}
          <div ref={setProvinceBarSlot} data-map-obstacle className="max-w-full empty:hidden" />
          <div ref={setGalapagosSlot} className="map-float empty:hidden" />
          {(rainLegends.length > 0 || (showSea && data.seaTemperature) || (layers.riverAlerts && data.riverAlerts)) && (
            // Fuera de la imagen descargada: ahí va la leyenda completa abajo (y flotando tapaba los globos).
            <div data-map-obstacle data-capture-ignore className="flex w-56 max-w-full flex-col gap-2">
              <RainLegend legends={rainLegends} sources={rainSources.map((source) => source.label)} />
              {showSea && data.seaTemperature && <SeaTemperatureLegend legend={data.seaTemperature.legend} />}
              {layers.riverAlerts && mapData.riverAlerts && <RiverAlertLegend snapshot={mapData.riverAlerts} dayIndex={alertDayIndex} />}
            </div>
          )}
        </div>

        <ResponsivePanel
          title={riskComponent.label}
          subtitle={riskComponent.description}
          icon={
            <IconTile className="bg-blue-600 text-white shadow-sm shadow-blue-600/30">
              <RiskIcon className="size-4.5" />
            </IconTile>
          }
          mobileOpen={mobileSheet === "layers"}
          desktopOpen={desktopPanels.layers}
          onClose={() => closePanel("layers")}
          desktopClassName="lg:top-4 lg:right-4 lg:bottom-auto lg:left-auto lg:w-95 lg:max-h-[calc(100%-2rem)]"
        >
          <div className="space-y-4">
            <ActiveLayersBar layers={activeLayers} />

            {riskTab === "amenaza" ? (
              <div className="space-y-5">
                <RainForecastSection
                  rain={data.rain}
                  day={forecastDay}
                  onDayChange={(day) => {
                    setAnimatingRain(false);
                    setForecastDay(day);
                    setForecastHours(null);
                  }}
                  hours={forecastHours}
                  onHoursChange={(hours) => {
                    setAnimatingRain(false);
                    setForecastHours(hours);
                  }}
                  animating={animatingRain}
                  animationLabel={rainMode === "hours" ? "Animar 3 → 24 h" : "Animar 24 → 72 h"}
                  onToggleAnimation={toggleRainAnimation}
                  exportProgress={rainExport}
                  onExportAnimation={exportRainAnimation}
                  windowPeriod={forecastWindow.data}
                  visible={showRain}
                  onVisibleChange={setShowRain}
                  error={forecast.error}
                  isLoading={forecast.isLoading || rainLoading}
                  opacity={opacity.forecast}
                  onOpacityChange={opacityHandler("forecast")}
                />
                <ObservedRainSection
                  availability={data.observedRain}
                  visible={showObservedRain}
                  onVisibleChange={setShowObservedRain}
                  product={observedProduct}
                  onProductChange={setObservedProduct}
                  hours={observedHours}
                  onHoursChange={setObservedHours}
                  accumulated={observed.data}
                  error={observed.error}
                  isLoading={(showObservedRain && (observed.isLoading || observedRainLoading)) || stations.isLoading}
                  active={showObservedRain || showStations || showImerg}
                  opacity={opacity.observed}
                  onOpacityChange={opacityHandler("observed")}
                >
                  <WeatherStationsRow
                    snapshot={stations.snapshot}
                    visible={showStations}
                    onVisibleChange={setShowStations}
                    error={stations.error}
                  />
                  <ImergRow
                    visible={showImerg}
                    onVisibleChange={setShowImerg}
                    opacity={opacity.imerg}
                    onOpacityChange={opacityHandler("imerg")}
                  />
                </ObservedRainSection>
                <RiversSection
                  data={data}
                  layers={layers}
                  onToggleLayer={toggleLayer}
                  alertDayIndex={alertDayIndex}
                  onAlertDayChange={setAlertDayIndex}
                  opacityOf={opacityOfLayer}
                  onOpacityChange={setOpacityOfLayer}
                />
                <FloodHubSection
                  data={data}
                  layers={layers}
                  onToggleLayer={toggleLayer}
                  opacity={opacityOfLayer("flash-floods")}
                  onOpacityChange={(value) => setOpacityOfLayer("flash-floods", value)}
                />
                <RiskLayersSection
                  component="amenaza"
                  enabled={riskLayersOn}
                  onToggle={toggleRiskLayer}
                  stateOf={riskViewState}
                  periodOf={periodOf}
                  isColored={isColored}
                  hiddenClassesOf={hiddenClassesOf}
                  onToggleClass={toggleClass}
                  onColoredChange={setColored}
                  opacityOf={(layer) => opacityOfLayer(layer.id)}
                  onOpacityChange={setOpacityOfLayer}
                  onPeriodChange={(id, days) => setRiskPeriods((current) => ({ ...current, [id]: days }))}
                />
                <SeaTemperatureSection
                  sea={data.seaTemperature}
                  visible={showSea}
                  onVisibleChange={setShowSea}
                  isLoading={seaLoading}
                  opacity={opacity.sea}
                  onOpacityChange={opacityHandler("sea")}
                />
              </div>
            ) : (
              <div className="space-y-5">
                <RiskLayersSection
                  component={riskTab}
                  rowsAfter={{
                    // La red vial provincial no es una capa de datos (solo teselas): va después de la RVE, en Exposición.
                    rve: (
                      <ProvincialRoadsRow
                        visible={showProvincialRoads}
                        onVisibleChange={setShowProvincialRoads}
                        opacity={opacityOfLayer("provincial-roads")}
                        onOpacityChange={(value) => setOpacityOfLayer("provincial-roads", value)}
                      />
                    ),
                  }}
                  enabled={riskLayersOn}
                  onToggle={toggleRiskLayer}
                  stateOf={riskViewState}
                  periodOf={periodOf}
                  isColored={isColored}
                  hiddenClassesOf={hiddenClassesOf}
                  onToggleClass={toggleClass}
                  onColoredChange={setColored}
                  opacityOf={(layer) => opacityOfLayer(layer.id)}
                  onOpacityChange={setOpacityOfLayer}
                  onPeriodChange={(id, days) => setRiskPeriods((current) => ({ ...current, [id]: days }))}
                />
                {/* Al final de Preparación, después de sus capas. */}
                {riskTab === "preparacion" && (
                  <PreparednessSection
                    provinces={cantonAnalysis.snapshot?.provinces ?? null}
                    weights={cantonAnalysis.snapshot?.preparednessWeights ?? null}
                    error={cantonAnalysis.error}
                    isLoading={cantonAnalysis.isLoading}
                    visible={showPreparedness}
                    onVisibleChange={setShowPreparedness}
                    opacity={opacityOfLayer("preparedness")}
                    onOpacityChange={(value) => setOpacityOfLayer("preparedness", value)}
                  />
                )}
                <p className="text-[11px] text-slate-500">
                  Lo que enciendas en cualquier componente se ve junto en el mapa, para cruzar la información.
                </p>
              </div>
            )}
          </div>
        </ResponsivePanel>

        <ResponsivePanel
          title={eventsTab === "analysis" ? "Alerta de inundación" : eventsTab === "closures" ? "Cierres viales" : "Eventos críticos"}
          subtitle={
            eventsTab === "closures"
              ? `MIT · reportes de novedad vial${closuresState.data ? ` · ${formatDateTime(closuresState.data.fetchedAt)}` : ""}`
              : eventsTab === "analysis"
              ? cantonAnalysis.snapshot
                ? `${parishWindowsLabel} · ${formatDateTime(cantonAnalysis.snapshot.updatedAt)}`
                : parishWindowsLabel
              : eventsError
                ? "Sin conexión con el servidor de datos"
                : `SNGR · ${EVENT_PERIODS.find((period) => period.value === eventFilters.period)?.label.toLowerCase()} · ${formatDateTime(fetchedAt)}`
          }
          icon={
            eventsTab === "closures" ? (
              <IconTile className="bg-orange-600 text-white shadow-sm shadow-orange-600/30">
                <AlertTriangleIcon className="size-4.5" />
              </IconTile>
            ) : (
              <PulsingAlertIcon />
            )
          }
          mobileOpen={mobileSheet === "events"}
          desktopOpen={desktopPanels.events}
          onClose={() => closePanel("events")}
          desktopClassName="lg:bottom-6 lg:left-4 lg:right-auto lg:w-90 lg:max-h-[calc(100%-11rem)]"
          desktopFooter={
            eventsTab === "events" &&
            events.length > 0 && (
              <EventsExpandButton
                expanded={eventsExpanded}
                total={filteredEvents.length}
                onToggle={() => setEventsExpanded((value) => !value)}
              />
            )
          }
        >
          <div className="mb-3">
            <SegmentedControl
              name="events-tab"
              label="Contenido del panel"
              value={eventsTab}
              options={[
                { value: "events", label: "Eventos" },
                { value: "analysis", label: "Alerta de inundación" },
                { value: "closures", label: "Cierres viales" },
              ]}
              onChange={setEventsTab}
            />
          </div>
          {eventsTab === "events" ? (
            <CriticalEventsPanel
              events={scopedEvents}
              filteredEvents={filteredEvents}
              filters={eventFilters}
              onFiltersChange={setEventFilters}
              fetchedAt={fetchedAt}
              error={eventsError}
              selectedId={selectedEventId}
              onSelect={selectEvent}
              expanded={eventsExpanded}
              showOnMap={showEventsOnMap}
              onShowOnMapChange={(show) => {
                setShowEventsOnMap(show);
                if (!show) setSelectedEventId(null);
              }}
            />
          ) : eventsTab === "closures" ? (
            <RoadClosuresPanel
              data={closuresData}
              error={closuresState.error}
              isLoading={closuresState.isLoading}
              filters={closureFilters}
              showOnMap={showClosuresOnMap}
              onShowOnMapChange={setShowClosuresOnMap}
              onFiltersChange={setClosureFilters}
              now={closuresNow}
              selectedKey={featureDetail.selected?.style.id === ROAD_CLOSURES_LAYER_ID ? featureDetail.selected.key : null}
              onSelect={selectClosure}
            />
          ) : (
            <ParishAlertPanel
              snapshot={analysisSnapshot}
              error={cantonAnalysis.error}
              isLoading={cantonAnalysis.isLoading}
              selectedCode={selectedParish?.code ?? null}
              onSelect={setSelectedParish}
              filters={parishFilters}
              onFiltersChange={setParishFilters}
              showOnMap={showParishesOnMap}
              onShowOnMapChange={(show) => {
                setShowParishesOnMap(show);
                if (!show) setSelectedParish(null);
              }}
            />
          )}
        </ResponsivePanel>

        <FeatureDetailPanel
          state={featureDetail.state}
          onClose={featureDetail.close}
          onNext={featureDetail.next}
          onPrevious={featureDetail.previous}
          onShowInTimeline={(hit) => openTimeline(hit.key)}
        />

        <RiverPanel
          target={riverTarget}
          onClose={() => setRiverTarget(null)}
        />

        <ActionsTimelineDialog
          open={showTimeline}
          onClose={() => setShowTimeline(false)}
          actions={timeline}
          layers={ACTION_LAYER_IDS.map((id, i) => ({ id, fetchedAt: actionStates[i].data?.fetchedAt ?? null }))}
          isLoading={actionStates.some((state) => state.isLoading)}
          error={actionStates.find((state) => state.error)?.error ?? null}
          onShowOnMap={showActionOnMap}
          focusKey={timelineFocus}
        />

        <SatLoginDialog open={showSatLogin} onClose={() => setShowSatLogin(false)} onUnlocked={onSatUnlocked} />
        {/* Solo se descarga (y se ve) después de entrar al SAT. */}
        {satUnlocked && <MethodologyDialog open={showMethodology} onClose={() => setShowMethodology(false)} />}

        {/*
          Eventos por día (plegado al inicio), a todo lo ancho de su franja.
          Celular y tablet: abajo, sobre la barra de Capas · Eventos · Acciones (arriba
          taparía las leyendas del mapa); se oculta mientras hay una hoja abierta.
          Escritorio: abajo, desde el panel de eventos (o su botón) hasta el panel de
          capas (o el borde, si está cerrado: 4 + 95 + 4 = 103).
        */}
        <EventsPerDayWidget
          until={fetchedAt}
          className={cn(
            "absolute right-3 bottom-24 left-3 z-1000 lg:bottom-6",
            (mobileSheet !== null || riverTarget !== null || featureDetail.state !== null) && "max-lg:hidden",
            desktopPanels.events ? "lg:left-98" : "lg:left-60",
            desktopPanels.layers ? "lg:right-103" : "lg:right-4",
          )}
        />

        {/* Escritorio: botones para reabrir los paneles cerrados. */}
        {!desktopPanels.layers && (
          <FloatingButton data-capture-ignore className="absolute top-4 right-4 hidden lg:flex" onClick={() => openDesktopPanel("layers")}>
            <LayersIcon className="size-4 text-blue-600" />
            Capas
          </FloatingButton>
        )}
        {!desktopPanels.events && (
          <FloatingButton data-capture-ignore className="absolute bottom-6 left-4 hidden lg:flex" onClick={() => openDesktopPanel("events")}>
            <CircleDotIcon className="size-4 text-red-600" />
            Eventos críticos
            <CountBadge count={criticalCount} />
          </FloatingButton>
        )}

        {/* Móvil y tablet: barra inferior para abrir las hojas. */}
        {mobileSheet === null && riverTarget === null && featureDetail.state === null && (
          <nav
            data-capture-ignore
            aria-label="Paneles del mapa"
            data-map-obstacle
            className="absolute bottom-6 left-1/2 z-1000 flex w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 gap-0.5 rounded-2xl bg-white/90 p-1.5 shadow-xl ring-1 shadow-slate-900/15 ring-slate-900/10 backdrop-blur-md lg:hidden"
          >
            <MobileBarButton onClick={() => openMobileSheet("layers")}>
              <LayersIcon className="size-4 text-blue-600" />
              Capas
            </MobileBarButton>
            <span aria-hidden="true" className="my-1.5 w-px bg-slate-200" />
            <MobileBarButton onClick={() => openMobileSheet("events")}>
              <CircleDotIcon className="size-4 text-red-600" />
              Eventos
              <CountBadge count={criticalCount} />
            </MobileBarButton>
            <span aria-hidden="true" className="my-1.5 w-px bg-slate-200" />
            <MobileBarButton onClick={() => openTimeline()}>
              <HistoryIcon className="size-4 text-emerald-700" />
              Acciones
            </MobileBarButton>
            <span aria-hidden="true" className="my-1.5 w-px bg-slate-200" />
            <MobileBarButton onClick={openSat}>
              <CloudRainIcon className="size-4 text-sky-700" />
              SAT
            </MobileBarButton>
          </nav>
        )}
      </div>
      </div>
    </div>
  );
}

function MobileBarButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-1.5 py-2.5 text-[13px] font-semibold whitespace-nowrap text-slate-800 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600"
    >
      {children}
    </button>
  );
}

function PulsingAlertIcon() {
  return (
    <span
      aria-hidden="true"
      className="relative grid size-9 shrink-0 place-items-center rounded-xl bg-red-600 text-white shadow-sm shadow-red-600/30"
    >
      <CircleDotIcon className="size-4.5" />
      <span className="absolute -top-1 -right-1 flex size-3">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-400 opacity-75 motion-reduce:animate-none" />
        <span className="relative inline-flex size-3 rounded-full border-2 border-white bg-red-500" />
      </span>
    </span>
  );
}

function CountBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1.5 text-[11px] font-bold text-white tabular-nums">
      {count}
      <span className="sr-only"> eventos críticos</span>
    </span>
  );
}

/** El día 1 si está disponible; si no, el primer día que lo esté. */
/** Los pasos de 3 h del WRF terminan a la 1, 4, 7… UTC. */
const BLOCK_OFFSET_MS = 60 * 60 * 1000;
const BLOCK_MS = 3 * 60 * 60 * 1000;
/** Se espera a que venza la caché de 5 min de la ventana en el backend. */
const BLOCK_DELAY_MS = 6 * 60 * 1000;
const currentBlock = () => Math.floor((Date.now() - BLOCK_OFFSET_MS - BLOCK_DELAY_MS) / BLOCK_MS);

/** Número del bloque de 3 h en curso: cambia al empezar el siguiente. */
function useForecastBlock(): number {
  const [block, setBlock] = useState(currentBlock);
  useEffect(() => {
    const timer = setInterval(() => setBlock(currentBlock()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);
  return block;
}

function initialForecastDay(rain: RainForecastAvailability | null): ForecastDay {
  const available = rain?.days.filter((item) => item.available).map((item) => item.day) ?? [];
  return available.includes(DEFAULT_FORECAST_DAY) ? DEFAULT_FORECAST_DAY : (available[0] ?? DEFAULT_FORECAST_DAY);
}

/** El primer producto satelital con datos recientes (el backend los ordena por preferencia: PERSIANN primero). */
function initialObservedProduct(observed: ObservedRainAvailability | null): ObservedRainProduct {
  const products = observed?.products ?? [];
  return (products.find((product) => !product.isStale) ?? products[0])?.key ?? "persiann";
}
