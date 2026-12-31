import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { Plus, Minus, Compass, Maximize2, Upload, PenTool, Palette, Tag, Satellite } from 'lucide-react';
import {
  getFieldDisplayColor,
  getFieldUsageBadgeText,
} from '../../constants/crops';
import {
  buildBaseMapStyle,
  getLayerVisibilityMap,
  TURKEY_DEFAULT_CENTER,
  TURKEY_DEFAULT_ZOOM,
  type MapLayerId,
} from '../../constants/mapLayers';
import { useGeolocation } from '../../hooks/useGeolocation';
import type { PlaceSearchResult } from '../../services/geocodingService';
import {
  buildSatelliteTileUrlTemplate,
  MAX_NDVI_SATELLITE_PASSES,
  searchSentinel2Scenes,
  type NdviSceneItem,
  type SatelliteIndexId,
} from '../../services/ndviService';
import type { SatelliteMapRequest } from '../satellite/SatelliteHealthDashboard';
import type { CropSeason, Field, FieldActivity } from '../../types';
import type { PolygonGeometry } from '../../types/geojson';
import {
  calculateAreaDekar,
  calculateBbox,
  calculateCenter,
  calculatePolygonEdges,
  createAccuracyCirclePolygon,
  findFieldContainingPoint,
  findMergeCandidateField,
  formatCoordinatesTR,
  splitPolygonByLine,
} from '../../utils/geoCalculations';
import { triangulatePolygonWithHoles } from '../../utils/maskTriangulator';
import {
  normalizeDegrees,
  shouldRecenterFollowCamera,
  unwrapVisualAngle,
} from '../../utils/gpsTracking';
import type { ParsedParcel } from '../../utils/tkgmParser';
import { FieldDetailSheet } from '../fields/FieldDetailSheet';
import { LayerSwitcher } from './LayerSwitcher';
import {
  FieldDetectionBanner,
  LiveLocationButton,
  LocationErrorToast,
} from './LiveLocationControl';
import { MapPlaceSearch } from './MapPlaceSearch';
import { NdviOverlayControl } from './NdviOverlayControl';
import {
  MIN_MANUAL_DRAW_AREA_DEKAR,
  PolygonDrawer,
  type MapInteractionMode,
} from './PolygonDrawer';

const GPS_ACCURACY_SOURCE_ID = 'tarlametri-gps-accuracy-source';
const GPS_ACCURACY_FILL_LAYER_ID = 'tarlametri-gps-accuracy-fill';
const GPS_ACCURACY_LINE_LAYER_ID = 'tarlametri-gps-accuracy-line';

const NDVI_FRAME_SOURCE_PREFIX = 'tarlametri-ndvi-raster-source-';
const NDVI_FRAME_LAYER_PREFIX = 'tarlametri-ndvi-raster-layer-';
const NDVI_MASK_SOURCE_ID = 'tarlametri-ndvi-focus-mask-source';
const NDVI_MASK_LAYER_ID = 'tarlametri-ndvi-focus-mask-layer';
const NDVI_PLAYBACK_HOLD_MS = 1100; // Görsel yüklendikten sonra ekranda kalma süresi
const NDVI_FRAME_LOAD_TIMEOUT_MS = 5500; // Yavaş karoda sonsuz beklemeyi önleme sınırı

const FIELDS_SOURCE_ID = 'tarlametri-fields-source';
const FIELDS_OWN_FILL_LAYER_ID = 'tarlametri-fields-own-fill';
const FIELDS_OWN_CASING_LAYER_ID = 'tarlametri-fields-own-casing';
const FIELDS_OWN_LINE_LAYER_ID = 'tarlametri-fields-own-line';
const FIELDS_NEIGHBOR_FILL_LAYER_ID = 'tarlametri-fields-neighbor-fill';
const FIELDS_NEIGHBOR_LINE_LAYER_ID = 'tarlametri-fields-neighbor-line';
const FIELDS_SELECTED_LINE_LAYER_ID = 'tarlametri-fields-selected-line';

const DRAW_SOURCE_ID = 'tarlametri-draw-source';
const DRAW_FILL_LAYER_ID = 'tarlametri-draw-fill';
const DRAW_LINE_LAYER_ID = 'tarlametri-draw-line';
const DRAW_POINTS_LAYER_ID = 'tarlametri-draw-points';

/** Mobil GPU akıcılığı için haritada eşzamanlı gösterilecek en fazla DOM etiket sayısı */
export const MAX_VISIBLE_DOM_LABELS = 60;

export interface MapViewportBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

/**
 * Çok sayıda tarla (60+) olduğunda yalnızca görünür harita penceresindeki en büyük/seçili
 * tarlaların etiketlerini seçerek mobil DOM & GPU yükünü sabit tutar.
 */
export function selectVisibleFieldsForLabels(
  fields: Field[],
  selectedFieldId: string | null,
  bounds: MapViewportBounds | null,
  maxLabels = MAX_VISIBLE_DOM_LABELS,
): Field[] {
  if (fields.length <= maxLabels) return fields;

  let candidates = fields;
  if (bounds) {
    const padLng = Math.max(0.005, (bounds.east - bounds.west) * 0.1);
    const padLat = Math.max(0.005, (bounds.north - bounds.south) * 0.1);
    const minLng = bounds.west - padLng;
    const maxLng = bounds.east + padLng;
    const minLat = bounds.south - padLat;
    const maxLat = bounds.north + padLat;

    candidates = fields.filter((f) => {
      if (f.id === selectedFieldId) return true;
      const [lng, lat] = f.center;
      return lng >= minLng && lng <= maxLng && lat >= minLat && lat <= maxLat;
    });
  }

  if (candidates.length <= maxLabels) return candidates;

  return [...candidates]
    .sort((a, b) => {
      if (a.id === selectedFieldId) return -1;
      if (b.id === selectedFieldId) return 1;
      return b.calculatedAreaDekar - a.calculatedAreaDekar;
    })
    .slice(0, maxLabels);
}

function getFieldLabelClassName(field: Field, isSelected: boolean): string {
  return [
    'pointer-events-auto rounded-lg px-2 py-1 text-center shadow-md transition-transform hover:scale-105',
    field.ownershipType === 'neighbor'
      ? 'border border-dashed border-stone-300 bg-stone-900/85 text-stone-100'
      : isSelected
        ? 'border-2 border-amber-300 bg-emerald-950/95 text-white ring-2 ring-amber-400/50'
        : 'border border-white/30 bg-stone-950/88 text-white',
  ].join(' ');
}

function getFieldLabelSignature(field: Field, colorMode: 'crop' | 'custom'): string {
  const areaStr = Number.isFinite(field.calculatedAreaDekar)
    ? field.calculatedAreaDekar.toFixed(2)
    : '0';
  const centerStr =
    Array.isArray(field.center) && field.center.length >= 2
      ? `${field.center[0].toFixed(6)},${field.center[1].toFixed(6)}`
      : '';
  return `${field.customName}|${field.ownershipType}|${field.landUseType ?? ''}|${field.currentCrop ?? ''}|${field.color}|${areaStr}|${centerStr}|${colorMode}`;
}

interface FarmMapProps {
  fields?: Field[];
  seasons?: CropSeason[];
  activities?: FieldActivity[];
  selectedFieldId?: string | null;
  focusNonce?: number;
  startDrawSignal?: number;
  isVisible?: boolean;
  satelliteMapRequest?: SatelliteMapRequest | null;
  onSelectField?: (fieldId: string | null) => void;
  onUpdateField?: (updated: Field) => void;
  onDeleteField?: (fieldId: string) => void;
  onSplitField?: (originalField: Field, partA: PolygonGeometry, partB: PolygonGeometry) => void;
  onMergeFields?: (fieldA: Field, fieldB: Field) => void;
  onFinishManualDraw?: (parcel: ParsedParcel) => void;
  onStartNewSeason?: (field: Field) => void;
  onDeleteSeason?: (seasonId: string) => void;
  onQuickActionForField?: (field: Field) => void;
  onOpenPhotosForField?: (field: Field) => void;
  onOpenImport?: () => void;
  onOpenSatelliteForField?: (field: Field) => void;
}

interface BlueDotElements {
  wrapper: HTMLDivElement;
  headingEl: HTMLDivElement;
}

function createBlueDotElement(): BlueDotElements {
  const wrapper = document.createElement('div');
  wrapper.className = 'gps-blue-dot-wrapper';
  wrapper.dataset.testid = 'gps-blue-dot';
  wrapper.dataset.moving = 'false';
  wrapper.setAttribute('aria-label', 'Anlık konumunuz');

  const pulse = document.createElement('div');
  pulse.className = 'gps-blue-dot-pulse';

  // Hareket hâlindeyken mavi noktanın ucunda beliren mavi yön oku + hafif yön hüzmesi
  const headingEl = document.createElement('div');
  headingEl.className = 'gps-blue-dot-heading';
  headingEl.dataset.testid = 'gps-heading-arrow';
  headingEl.setAttribute('aria-hidden', 'true');
  headingEl.innerHTML =
    '<svg viewBox="0 0 52 52" width="52" height="52" xmlns="http://www.w3.org/2000/svg">' +
    '<defs><radialGradient id="tm-gps-cone" cx="50%" cy="50%" r="50%">' +
    '<stop offset="15%" stop-color="#2563eb" stop-opacity="0.34"/>' +
    '<stop offset="100%" stop-color="#2563eb" stop-opacity="0"/>' +
    '</radialGradient></defs>' +
    '<path d="M26 26 L13 5 A24 24 0 0 1 39 5 Z" fill="url(#tm-gps-cone)"/>' +
    '<path d="M26 2.5 L32.5 13.5 L26 11 L19.5 13.5 Z" fill="#2563eb" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/>' +
    '</svg>';

  const core = document.createElement('div');
  core.className = 'gps-blue-dot-core';

  wrapper.appendChild(pulse);
  wrapper.appendChild(headingEl);
  wrapper.appendChild(core);
  return { wrapper, headingEl };
}

function createFieldLabelElement(
  field: Field,
  isSelected: boolean,
  colorMode: 'crop' | 'custom',
  onClick: () => void,
): { containerEl: HTMLDivElement; buttonEl: HTMLButtonElement } {
  // Dış sarmalayıcıyı MapLibre Marker yönetir (.maplibregl-marker + transform); sınıfı asla ezilmez!
  const containerEl = document.createElement('div');

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.testid = 'field-map-label';
  btn.className = getFieldLabelClassName(field, isSelected);

  const header = document.createElement('span');
  header.className = 'flex items-center justify-center gap-1';

  const dot = document.createElement('span');
  dot.className = 'h-2 w-2 shrink-0 rounded-full ring-1 ring-white/50';
  dot.style.backgroundColor = getFieldDisplayColor(field, colorMode);

  const title = document.createElement('span');
  title.className = 'block max-w-[140px] truncate text-[11px] font-bold leading-tight';
  title.textContent = field.customName;

  header.appendChild(dot);
  header.appendChild(title);

  const sub = document.createElement('span');
  sub.className = 'block text-[10px] font-medium text-amber-300 leading-tight mt-0.5';
  const dekarStr = `${field.calculatedAreaDekar.toLocaleString('tr-TR')} da`;
  const usageBadge = getFieldUsageBadgeText(field);
  sub.textContent = usageBadge ? `${usageBadge} • ${dekarStr}` : dekarStr;

  btn.appendChild(header);
  btn.appendChild(sub);
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });

  containerEl.appendChild(btn);
  return { containerEl, buttonEl: btn };
}

function createDrawVertexElement(index: number): HTMLDivElement {
  const el = document.createElement('div');
  el.dataset.testid = 'draw-vertex-handle';
  el.title = `Köşe ${index + 1} (Sürükleyerek düzeltin)`;
  el.setAttribute('aria-label', `Çizim köşesi ${index + 1}`);
  el.className =
    'flex h-6 w-6 cursor-grab items-center justify-center rounded-full border-2 border-white bg-amber-400 text-[10px] font-extrabold text-emerald-950 shadow-md ring-2 ring-emerald-950/40 active:cursor-grabbing select-none touch-none';
  el.textContent = String(index + 1);
  el.addEventListener('click', (e) => {
    e.stopPropagation();
  });
  return el;
}

function createEdgeLengthElement(label: string): HTMLDivElement {
  const el = document.createElement('div');
  el.dataset.testid = 'draw-edge-length-label';
  el.className =
    'pointer-events-none whitespace-nowrap rounded-md bg-stone-950/90 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 shadow-sm ring-1 ring-amber-400/45';
  el.textContent = label;
  return el;
}

function fieldsToFeatureCollection(
  fields: Field[],
  colorMode: 'crop' | 'custom',
) {
  return {
    type: 'FeatureCollection' as const,
    features: fields.map((f) => ({
      type: 'Feature' as const,
      id: f.id,
      properties: {
        id: f.id,
        customName: f.customName,
        ownershipType: f.ownershipType,
        color: getFieldDisplayColor(f, colorMode),
      },
      geometry: f.geometry,
    })),
  };
}

function buildDrawPreviewGeoJson(
  points: [number, number][],
  mode: MapInteractionMode,
) {
  const features: {
    type: 'Feature';
    properties: Record<string, unknown>;
    geometry:
      | { type: 'Point'; coordinates: [number, number] }
      | { type: 'LineString'; coordinates: [number, number][] }
      | PolygonGeometry;
  }[] = [];

  points.forEach((pt, index) => {
    features.push({
      type: 'Feature',
      properties: { index },
      geometry: { type: 'Point', coordinates: pt },
    });
  });

  if (points.length >= 2) {
    features.push({
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates:
          mode === 'draw' && points.length >= 3 ? [...points, points[0]] : points,
      },
    });
  }

  if (mode === 'draw' && points.length >= 3) {
    features.push({
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: [[...points, points[0]]],
      },
    });
  }

  return {
    type: 'FeatureCollection' as const,
    features,
  };
}

/**
 * Kendi ve kiralık parsellerin dışındaki alanı hafifçe karartmak için
 * parselleri çevreleyen sıkı bölgesel dış çerçeve içine tarla sınırlarını
 * delik (hole) olarak açan GeoJSON üretir.
 * Bitişik/bölünmüş parsellerin kenarlarının `earcut` üçgenlemesini bozmaması için
 * temas eden delikler ~0.35m içeri mikro-çekilir (beyaz sınır çizgisinin altında görünmez).
 */
function buildParcelFocusMaskGeoJson(fields: Field[]) {
  interface RawHole {
    pts: [number, number][];
    bbox: [number, number, number, number];
  }

  const signedArea = (ring: [number, number][]) => {
    let sum = 0;
    for (let i = 0; i < ring.length - 1; i += 1) {
      sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    }
    return sum / 2;
  };

  const ringBbox = (ring: [number, number][]): [number, number, number, number] => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of ring) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    return [minX, minY, maxX, maxY];
  };

  // Temas eden deliklerin earcut çakışmasını önlemek için çok küçük (~0.35m) içe çekme
  const microInsetCwRing = (
    cwClosed: [number, number][],
    insetMeters = 0.35,
  ): [number, number][] => {
    const open = cwClosed.slice(0, -1);
    const n = open.length;
    if (n < 3) return cwClosed;
    const avgLat = open.reduce((s, p) => s + p[1], 0) / n;
    const mLat = 111_320;
    const mLng = Math.max(1000, 111_320 * Math.cos((avgLat * Math.PI) / 180));
    const [refLng, refLat] = open[0];
    const pts = open.map(([lng, lat]) => [
      (lng - refLng) * mLng,
      (lat - refLat) * mLat,
    ]);
    // CW yönünde iç normal her kenarın sağındadır: (dy/len, -dx/len)
    const normals: [number, number][] = [];
    for (let i = 0; i < n; i += 1) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) return cwClosed;
      normals.push([dy / len, -dx / len]);
    }
    const shifted: [number, number][] = [];
    for (let i = 0; i < n; i += 1) {
      const n1 = normals[(i - 1 + n) % n];
      const n2 = normals[i];
      const denom = 1 + n1[0] * n2[0] + n1[1] * n2[1];
      let ox = n1[0] * insetMeters;
      let oy = n1[1] * insetMeters;
      if (denom > 0.2) {
        const sc = insetMeters / denom;
        ox = (n1[0] + n2[0]) * sc;
        oy = (n1[1] + n2[1]) * sc;
        const mag = Math.hypot(ox, oy);
        if (mag > insetMeters * 2.2) {
          ox = (ox / mag) * insetMeters * 2.2;
          oy = (oy / mag) * insetMeters * 2.2;
        }
      }
      shifted.push([
        refLng + (pts[i][0] + ox) / mLng,
        refLat + (pts[i][1] + oy) / mLat,
      ]);
    }
    const closed: [number, number][] = [...shifted, shifted[0]];
    // Yön tersine döndüyse orijinali koru
    return signedArea(closed) < 0 ? closed : cwClosed;
  };

  const rawHoles: RawHole[] = [];

  const pushHole = (rawRing: number[][] | undefined) => {
    if (!rawRing || rawRing.length < 4) return;
    const deduped: [number, number][] = [];
    for (const p of rawRing) {
      const pt: [number, number] = [p[0], p[1]];
      const prev = deduped[deduped.length - 1];
      if (
        !prev ||
        Math.abs(prev[0] - pt[0]) > 1e-9 ||
        Math.abs(prev[1] - pt[1]) > 1e-9
      ) {
        deduped.push(pt);
      }
    }
    if (deduped.length < 3) return;
    const first = deduped[0];
    const last = deduped[deduped.length - 1];
    if (
      Math.abs(first[0] - last[0]) > 1e-9 ||
      Math.abs(first[1] - last[1]) > 1e-9
    ) {
      deduped.push([first[0], first[1]]);
    }
    if (deduped.length < 4) return;
    const areaVal = signedArea(deduped);
    if (Math.abs(areaVal) <= 1e-13) return;
    // Dış halka CCW olduğu için iç delik halkaları CW (negatif alan) olmalı
    const cw = areaVal > 0 ? [...deduped].reverse() : deduped;
    rawHoles.push({ pts: cw, bbox: ringBbox(cw) });
  };

  for (const field of fields) {
    if (field.ownershipType === 'neighbor') continue;
    if (field.geometry.type === 'Polygon') {
      pushHole(field.geometry.coordinates[0]);
    } else if (field.geometry.type === 'MultiPolygon') {
      for (const poly of field.geometry.coordinates) {
        pushHole(poly[0]);
      }
    }
  }

  if (rawHoles.length === 0) {
    return { type: 'FeatureCollection' as const, features: [] };
  }

  // Bbox'ı temas eden/çakışan bitişik delikleri tespit edip ~0.35m içeri al
  const padTol = 1e-5; // ~1 metre
  const holes: [number, number][][] = rawHoles.map((h, idx) => {
    const touchesOther = rawHoles.some((other, j) => {
      if (j === idx) return false;
      return !(
        h.bbox[2] + padTol < other.bbox[0] ||
        other.bbox[2] + padTol < h.bbox[0] ||
        h.bbox[3] + padTol < other.bbox[1] ||
        other.bbox[3] + padTol < h.bbox[1]
      );
    });
    return touchesOther ? microInsetCwRing(h.pts, 0.35) : h.pts;
  });

  // Tüm dünya yerine tarlaların ±2° (~220 km) çevresi: yüksek zoomda geojson-vt keskinliği
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const h of rawHoles) {
    if (h.bbox[0] < minLng) minLng = h.bbox[0];
    if (h.bbox[1] < minLat) minLat = h.bbox[1];
    if (h.bbox[2] > maxLng) maxLng = h.bbox[2];
    if (h.bbox[3] > maxLat) maxLat = h.bbox[3];
  }
  const outerW = Math.max(-180, minLng - 2);
  const outerS = Math.max(-85, minLat - 2);
  const outerE = Math.min(180, maxLng + 2);
  const outerN = Math.min(85, maxLat + 2);

  // Sıkı bölgesel dış halka (CCW)
  const outerRing: [number, number][] = [
    [outerW, outerS],
    [outerE, outerS],
    [outerE, outerN],
    [outerW, outerN],
    [outerW, outerS],
  ];

  // Deliksiz dışbükey üçgenlere böl: geojson-vt karo sınırı delik kesme artefaktını %100 engeller
  const triangles = triangulatePolygonWithHoles(outerRing, holes);
  if (triangles && triangles.length > 0) {
    return {
      type: 'FeatureCollection' as const,
      features: [
        {
          type: 'Feature' as const,
          properties: {},
          geometry: {
            type: 'MultiPolygon' as const,
            coordinates: triangles.map((tri) => [tri]),
          },
        },
      ],
    };
  }

  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: {},
        geometry: {
          type: 'Polygon' as const,
          coordinates: [outerRing, ...holes],
        },
      },
    ],
  };
}

export function FarmMap({
  fields = [],
  seasons = [],
  activities = [],
  selectedFieldId = null,
  focusNonce = 0,
  startDrawSignal = 0,
  satelliteMapRequest = null,
  isVisible = true,
  onSelectField,
  onUpdateField,
  onDeleteField,
  onSplitField,
  onMergeFields,
  onFinishManualDraw,
  onStartNewSeason,
  onDeleteSeason,
  onQuickActionForField,
  onOpenPhotosForField,
  onOpenImport,
  onOpenSatelliteForField,
}: FarmMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const blueDotMarkerRef = useRef<maplibregl.Marker | null>(null);
  const blueDotElementsRef = useRef<BlueDotElements | null>(null);
  const blueDotHeadingStateRef = useRef<{
    isMoving: boolean;
    heading: number | null;
    continuousVisualAngle: number | null;
  }>({
    isMoving: false,
    heading: null,
    continuousVisualAngle: null,
  });
  const lastFollowedCenterRef = useRef<[number, number] | null>(null);
  const fieldLabelMarkersMapRef = useRef<
    Map<
      string,
      {
        marker: maplibregl.Marker;
        el: HTMLButtonElement;
        field: Field;
        signature: string;
      }
    >
  >(new Map());
  const drawVertexMarkersRef = useRef<maplibregl.Marker[]>([]);
  const drawEdgeMarkersRef = useRef<maplibregl.Marker[]>([]);
  const mapLoadedRef = useRef(false);
  const followUserRef = useRef(false);

  // 60 FPS sürükleme/yakınlaştırma sırasında React re-render'ını sıfırlamak için doğrudan DOM referansları
  const coordsSpanRef = useRef<HTMLSpanElement>(null);
  const zoomSpanRef = useRef<HTMLSpanElement>(null);
  const compassIconRef = useRef<SVGSVGElement>(null);
  const lastViewRef = useRef<{ lng: number; lat: number; zoom: number; bearing: number }>({
    lng: TURKEY_DEFAULT_CENTER[0],
    lat: TURKEY_DEFAULT_CENTER[1],
    zoom: TURKEY_DEFAULT_ZOOM,
    bearing: 0,
  });

  const [activeLayer, setActiveLayer] = useState<MapLayerId>('hybrid');
  const [colorMode, setColorMode] = useState<'crop' | 'custom'>('crop');
  const [showFieldLabels, setShowFieldLabels] = useState(true);
  const [ndviEnabled, setNdviEnabled] = useState(false);
  const [ndviPanelExpanded, setNdviPanelExpanded] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : true,
  );
  const ndviPanelExpandedRef = useRef(ndviPanelExpanded);
  const [ndviIndexId, setNdviIndexId] = useState<SatelliteIndexId>('ndvi');
  const [ndviScenes, setNdviScenes] = useState<NdviSceneItem[]>([]);
  const [selectedNdviSceneId, setSelectedNdviSceneId] = useState<string | null>(null);
  const [ndviOpacity, setNdviOpacity] = useState(0.78);
  const [ndviFocusParcels, setNdviFocusParcels] = useState(false);
  const [ndviCompareEnabled, setNdviCompareEnabled] = useState(false);
  const [ndviCompareSceneId, setNdviCompareSceneId] = useState<string | null>(null);
  const [ndviCompareActiveSlot, setNdviCompareActiveSlot] = useState<'before' | 'after'>('after');
  const [ndviPlaying, setNdviPlaying] = useState(false);
  const [ndviFrameLoading, setNdviFrameLoading] = useState(false);
  const [ndviLoading, setNdviLoading] = useState(false);
  const [ndviError, setNdviError] = useState<string | null>(null);
  const ndviReqSeqRef = useRef(0);
  const ndviAbortRef = useRef<AbortController | null>(null);
  const ndviFramePoolRef = useRef<
    Map<string, { sourceId: string; layerId: string }>
  >(new Map());
  const prevVisibleNdviKeyRef = useRef<string | null>(null);
  const ndviEnabledRef = useRef(ndviEnabled);
  const isVisibleRef = useRef(isVisible);
  const pendingFocusRef = useRef<{
    bounds: [[number, number], [number, number]];
    maxZoom: number;
    bottomSheetOpen: boolean;
  } | null>(null);

  const [followUser, setFollowUser] = useState(false);
  const [mapReadyTick, setMapReadyTick] = useState(0);
  const [viewportTick, setViewportTick] = useState(0);
  const [mapInitError, setMapInitError] = useState<string | null>(null);

  const fieldsCountRef = useRef(fields.length);
  fieldsCountRef.current = fields.length;
  const selectedFieldIdRef = useRef<string | null>(selectedFieldId);
  selectedFieldIdRef.current = selectedFieldId;

  // Elle çizim / 2'ye bölme durumu
  const [interactionMode, setInteractionMode] = useState<MapInteractionMode>('view');
  const [drawPoints, setDrawPoints] = useState<[number, number][]>([]);
  const [splittingField, setSplittingField] = useState<Field | null>(null);
  const [splitError, setSplitError] = useState<string | null>(null);

  const interactionModeRef = useRef<MapInteractionMode>('view');
  const splittingFieldRef = useRef<Field | null>(null);
  const drawPointsRef = useRef<[number, number][]>([]);
  const onSelectFieldRef = useRef(onSelectField);
  const onSplitFieldRef = useRef(onSplitField);

  useEffect(() => {
    interactionModeRef.current = interactionMode;
  }, [interactionMode]);
  useEffect(() => {
    splittingFieldRef.current = splittingField;
  }, [splittingField]);
  useEffect(() => {
    drawPointsRef.current = drawPoints;
  }, [drawPoints]);
  useEffect(() => {
    onSelectFieldRef.current = onSelectField;
  }, [onSelectField]);
  useEffect(() => {
    onSplitFieldRef.current = onSplitField;
  }, [onSplitField]);

  const { position, status, error, startTracking, clearError } = useGeolocation();

  const syncBlueDotHeadingVisual = useCallback((mapBearing: number) => {
    const els = blueDotElementsRef.current;
    const hState = blueDotHeadingStateRef.current;
    if (!els) return;

    if (hState.isMoving && hState.heading !== null) {
      const targetVisual = normalizeDegrees(hState.heading - mapBearing);
      const unwrapped = unwrapVisualAngle(
        hState.continuousVisualAngle,
        targetVisual,
      );
      hState.continuousVisualAngle = unwrapped;
      els.wrapper.dataset.moving = 'true';
      els.wrapper.dataset.heading = String(Math.round(hState.heading));
      els.headingEl.style.setProperty('--gps-heading-deg', `${unwrapped.toFixed(1)}deg`);
      els.headingEl.classList.add('is-visible');
    } else {
      els.wrapper.dataset.moving = 'false';
      delete els.wrapper.dataset.heading;
      els.headingEl.classList.remove('is-visible');
    }
  }, []);

  useEffect(() => {
    followUserRef.current = followUser;
    if (!followUser) {
      lastFollowedCenterRef.current = null;
    }
  }, [followUser]);

  // Dışarıdan "Haritada Elle Çiz" tetiklendiğinde çizim modunu aç
  useEffect(() => {
    if (startDrawSignal > 0) {
      setInteractionMode('draw');
      setDrawPoints([]);
      setSplittingField(null);
      setSplitError(null);
      onSelectFieldRef.current?.(null);
    }
  }, [startDrawSignal]);

  const selectedField = useMemo(
    () => fields.find((f) => f.id === selectedFieldId) ?? null,
    [fields, selectedFieldId],
  );

  const selectedFieldMergeCandidate = useMemo(
    () => (selectedField ? findMergeCandidateField(selectedField, fields) : null),
    [selectedField, fields],
  );

  const selectedFieldSeasons = useMemo(
    () => (selectedField ? seasons.filter((s) => s.fieldId === selectedField.id) : []),
    [seasons, selectedField],
  );

  const selectedFieldActivities = useMemo(
    () => (selectedField ? activities.filter((a) => a.fieldId === selectedField.id) : []),
    [activities, selectedField],
  );

  // "Ürüne Göre Renklendir" modu için canlı ürün / arazi kullanımı lejandı
  const cropLegendItems = useMemo(() => {
    const mapByCrop = new Map<string, { label: string; color: string; totalDekar: number; count: number }>();
    for (const f of fields) {
      if (f.ownershipType === 'neighbor') continue;
      const label = getFieldUsageBadgeText(f)?.trim() || 'Ekim Girilmedi';
      const existing = mapByCrop.get(label);
      if (existing) {
        existing.totalDekar = Math.round((existing.totalDekar + f.calculatedAreaDekar) * 100) / 100;
        existing.count += 1;
      } else {
        mapByCrop.set(label, {
          label,
          color: getFieldDisplayColor(f, 'crop'),
          totalDekar: f.calculatedAreaDekar,
          count: 1,
        });
      }
    }
    return Array.from(mapByCrop.values()).sort((a, b) => b.totalDekar - a.totalDekar);
  }, [fields]);

  // Kullanıcının anlık GPS koordinatının hangi tarla içinde olduğunu hesapla
  const detectedField = useMemo(() => {
    if (!position || fields.length === 0) return null;
    return findFieldContainingPoint([position.lng, position.lat], fields);
  }, [position, fields]);

  const liveDrawAreaDekar = useMemo(() => {
    if (interactionMode !== 'draw' || drawPoints.length < 3) return null;
    const poly: PolygonGeometry = {
      type: 'Polygon',
      coordinates: [[...drawPoints, drawPoints[0]]],
    };
    return calculateAreaDekar(poly);
  }, [interactionMode, drawPoints]);

  const drawEdgeStats = useMemo(() => {
    if (interactionMode !== 'draw' || drawPoints.length < 2) {
      return { edges: [], totalPerimeterMeters: 0 };
    }
    return calculatePolygonEdges(drawPoints, drawPoints.length >= 3);
  }, [interactionMode, drawPoints]);

  const handleSelectSearchPlace = useCallback((place: PlaceSearchResult) => {
    const map = mapRef.current;
    if (!map) return;
    setFollowUser(false);
    if (place.bbox && typeof map.fitBounds === 'function') {
      const [west, south, east, north] = place.bbox;
      map.fitBounds(
        [
          [west, south],
          [east, north],
        ],
        { padding: 48, maxZoom: 15, duration: 800 },
      );
    } else {
      map.flyTo({
        center: place.center,
        zoom: 14,
        duration: 800,
      });
    }
  }, []);

  useEffect(() => {
    ndviEnabledRef.current = ndviEnabled;
  }, [ndviEnabled]);

  useEffect(() => {
    isVisibleRef.current = isVisible;
  }, [isVisible]);

  const executeFitBounds = useCallback(
    (
      bounds: [[number, number], [number, number]],
      opts?: { maxZoom?: number; bottomSheetOpen?: boolean },
    ): boolean => {
      const map = mapRef.current;
      if (!map || typeof map.fitBounds !== 'function') return false;

      if (typeof map.resize === 'function') {
        map.resize();
      }

      const container = containerRef.current;
      const w = container?.clientWidth ?? 0;
      const h = container?.clientHeight ?? 0;

      // Harita sekmesi henüz gizliyse veya layout boyutu 0 ise görünür olunca tekrarlamak üzere beklet
      if (!isVisibleRef.current) {
        return false;
      }

      const mobile =
        typeof window !== 'undefined' && window.innerWidth < 640;
      let padding:
        | number
        | { top: number; bottom: number; left: number; right: number } = 72;

      if (w > 0 && h > 0) {
        if (mobile) {
          const top = Math.min(82, Math.round(h * 0.16));
          const right = Math.min(58, Math.round(w * 0.16));
          const left = Math.min(24, Math.round(w * 0.08));
          const bottom = opts?.bottomSheetOpen
            ? Math.min(260, Math.round(h * 0.42))
            : ndviEnabledRef.current
              ? Math.min(108, Math.round(h * 0.2))
              : Math.min(72, Math.round(h * 0.14));
          padding = { top, bottom, left, right };
        } else {
          const right = ndviEnabledRef.current
            ? Math.min(315, Math.round(w * 0.34))
            : Math.min(72, Math.round(w * 0.15));
          const left = Math.min(72, Math.round(w * 0.15));
          const vertical = Math.min(72, Math.round(h * 0.18));
          padding = { top: vertical, bottom: vertical, left, right };
        }
      }

      map.fitBounds(bounds, {
        padding,
        maxZoom: opts?.maxZoom ?? 17,
        duration: 750,
      });
      return true;
    },
    [],
  );

  const focusOnField = useCallback(
    (field: Field, options?: { bottomSheetOpen?: boolean }) => {
      setFollowUser(false);
      const [minLng, minLat, maxLng, maxLat] = calculateBbox(field.geometry);
      const bounds: [[number, number], [number, number]] = [
        [minLng, minLat],
        [maxLng, maxLat],
      ];
      const bottomSheetOpen =
        options?.bottomSheetOpen ??
        Boolean(
          selectedFieldIdRef.current === field.id &&
            typeof window !== 'undefined' &&
            window.innerWidth < 640,
        );
      const req = { bounds, maxZoom: 17, bottomSheetOpen };

      if (!executeFitBounds(bounds, req)) {
        pendingFocusRef.current = req;
        return;
      }

      // Sekme gizliden görünür hâle aynı frame içinde geçtiyse layout boyutu boyanınca 1 kez daha düzelt
      const c = containerRef.current;
      if (
        c &&
        (c.clientWidth === 0 || c.clientHeight === 0) &&
        typeof window !== 'undefined' &&
        typeof window.requestAnimationFrame === 'function'
      ) {
        pendingFocusRef.current = req;
        window.requestAnimationFrame(() => {
          const pending = pendingFocusRef.current;
          if (!pending) return;
          if (executeFitBounds(pending.bounds, pending)) {
            pendingFocusRef.current = null;
          }
        });
      } else {
        pendingFocusRef.current = null;
      }
    },
    [executeFitBounds],
  );

  const focusOnAllOwnParcels = useCallback(() => {
    const own = fields.filter((f) => f.ownershipType !== 'neighbor');
    if (own.length === 0) return;
    let minLng = Infinity;
    let minLat = Infinity;
    let maxLng = -Infinity;
    let maxLat = -Infinity;
    for (const f of own) {
      const [w, s, e, n] = calculateBbox(f.geometry);
      if (w < minLng) minLng = w;
      if (s < minLat) minLat = s;
      if (e > maxLng) maxLng = e;
      if (n > maxLat) maxLat = n;
    }
    if (!Number.isFinite(minLng) || !Number.isFinite(minLat)) return;
    setFollowUser(false);
    const bounds: [[number, number], [number, number]] = [
      [minLng, minLat],
      [maxLng, maxLat],
    ];
    if (!executeFitBounds(bounds, { maxZoom: 16, bottomSheetOpen: false })) {
      pendingFocusRef.current = { bounds, maxZoom: 16, bottomSheetOpen: false };
    }
  }, [fields, executeFitBounds]);

  // Harita sekmesi gizliden görünür hâle geçtiğinde boyutu tazele ve bekleyen parsel odaklamasını uygula
  useEffect(() => {
    if (!isVisible) return;
    const map = mapRef.current;
    if (!map) return;

    const flush = () => {
      if (typeof map.resize === 'function') {
        map.resize();
      }
      const pending = pendingFocusRef.current;
      if (pending && executeFitBounds(pending.bounds, pending)) {
        pendingFocusRef.current = null;
      }
    };

    if (
      typeof window !== 'undefined' &&
      typeof window.requestAnimationFrame === 'function'
    ) {
      const rafId = window.requestAnimationFrame(flush);
      return () => window.cancelAnimationFrame(rafId);
    }
    flush();
  }, [isVisible, executeFitBounds]);

  const loadNdviScenes = useCallback(
    async (
      forceRefresh = false,
      preferredSceneId?: string,
      explicitBbox?: [number, number, number, number],
    ) => {
      ndviAbortRef.current?.abort();
      const seq = ++ndviReqSeqRef.current;
      const controller =
        typeof AbortController !== 'undefined' ? new AbortController() : null;
      ndviAbortRef.current = controller;

      let targetBbox: [number, number, number, number];
      if (explicitBbox) {
        targetBbox = explicitBbox;
      } else if (selectedField) {
        targetBbox = calculateBbox(selectedField.geometry);
      } else if (fields.length > 0) {
        let minLng = Infinity;
        let minLat = Infinity;
        let maxLng = -Infinity;
        let maxLat = -Infinity;
        for (const f of fields) {
          const [w, s, e, n] = calculateBbox(f.geometry);
          if (w < minLng) minLng = w;
          if (s < minLat) minLat = s;
          if (e > maxLng) maxLng = e;
          if (n > maxLat) maxLat = n;
        }
        targetBbox =
          Number.isFinite(minLng) && Number.isFinite(minLat)
            ? [minLng, minLat, maxLng, maxLat]
            : [lastViewRef.current.lng - 0.05, lastViewRef.current.lat - 0.05, lastViewRef.current.lng + 0.05, lastViewRef.current.lat + 0.05];
      } else {
        const c = mapRef.current?.getCenter?.() ?? {
          lng: lastViewRef.current.lng,
          lat: lastViewRef.current.lat,
        };
        targetBbox = [c.lng - 0.05, c.lat - 0.05, c.lng + 0.05, c.lat + 0.05];
      }

      setNdviLoading(true);
      setNdviError(null);
      try {
        const { scenes } = await searchSentinel2Scenes(targetBbox, {
          daysBack: 180,
          maxScenes: MAX_NDVI_SATELLITE_PASSES,
          forceRefresh,
          signal: controller?.signal,
        });
        if (ndviReqSeqRef.current !== seq || controller?.signal.aborted) return;
        setNdviScenes(scenes);
        if (preferredSceneId && scenes.some((s) => s.id === preferredSceneId)) {
          setSelectedNdviSceneId(preferredSceneId);
        } else if (scenes.length > 0) {
          setSelectedNdviSceneId((prev) =>
            !forceRefresh && prev && scenes.some((s) => s.id === prev)
              ? prev
              : scenes[0].id,
          );
        } else {
          setSelectedNdviSceneId(null);
        }
      } catch (err) {
        if (ndviReqSeqRef.current !== seq || controller?.signal.aborted) return;
        setNdviError(
          err instanceof Error ? err.message : 'Uydu NDVI katmanı yüklenemedi.',
        );
      } finally {
        if (ndviReqSeqRef.current === seq) {
          setNdviLoading(false);
        }
      }
    },
    [selectedField, fields],
  );

  useEffect(() => {
    return () => {
      ndviAbortRef.current?.abort();
    };
  }, []);

  const isMobileViewport = () =>
    typeof window !== 'undefined' && window.innerWidth < 640;

  useEffect(() => {
    ndviPanelExpandedRef.current = ndviPanelExpanded;
  }, [ndviPanelExpanded]);

  const handleToggleNdvi = useCallback(() => {
    setNdviEnabled((prev) => {
      const next = !prev;
      if (next) {
        const mobile = isMobileViewport();
        setNdviPanelExpanded(!mobile);
        if (mobile) {
          onSelectField?.(null);
        }
        void loadNdviScenes(false);
      }
      return next;
    });
  }, [loadNdviScenes, onSelectField]);

  const handleShowFieldNdviOnMap = useCallback(
    (field: Field, sceneId: string) => {
      const mobile = isMobileViewport();
      setNdviEnabled(true);
      ndviEnabledRef.current = true;
      setNdviPanelExpanded(!mobile);
      if (mobile) {
        onSelectField?.(null);
      }
      focusOnField(field, { bottomSheetOpen: false });
      setNdviIndexId('ndvi');
      setSelectedNdviSceneId(sceneId);
      void loadNdviScenes(false, sceneId, calculateBbox(field.geometry));
    },
    [focusOnField, loadNdviScenes, onSelectField],
  );

  // Uydu & Bitki Sağlığı sekmesinden gelen "Haritada Gör" isteğini uygula
  useEffect(() => {
    if (!satelliteMapRequest) return;
    const mobile = isMobileViewport();
    setNdviEnabled(true);
    ndviEnabledRef.current = true;
    setNdviPanelExpanded(!mobile);
    setNdviIndexId(satelliteMapRequest.indexId);
    setNdviPlaying(false);
    focusOnField(satelliteMapRequest.field, { bottomSheetOpen: false });
    if (satelliteMapRequest.sceneId) {
      setSelectedNdviSceneId(satelliteMapRequest.sceneId);
    }
    if (satelliteMapRequest.compareSceneId) {
      setNdviCompareEnabled(true);
      setNdviCompareSceneId(satelliteMapRequest.compareSceneId);
      setNdviCompareActiveSlot('after');
    } else {
      setNdviCompareEnabled(false);
      setNdviCompareActiveSlot('after');
    }
    void loadNdviScenes(
      false,
      satelliteMapRequest.sceneId,
      calculateBbox(satelliteMapRequest.field.geometry),
    );
  }, [satelliteMapRequest, focusOnField, loadNdviScenes]);

  useEffect(() => {
    if (!ndviEnabled) {
      setNdviPlaying(false);
      setNdviFrameLoading(false);
    }
  }, [ndviEnabled]);

  const hasOwnParcels = useMemo(
    () => fields.some((f) => f.ownershipType !== 'neighbor'),
    [fields],
  );

  const displayedNdviSceneId =
    ndviCompareEnabled &&
    ndviCompareActiveSlot === 'before' &&
    ndviCompareSceneId
      ? ndviCompareSceneId
      : selectedNdviSceneId;

  // Sıradaki kareyi (oynatmada N+1, A/B kıyaslamada diğer tarih) arka planda önden yükle
  const preloadNdviSceneId = useMemo(() => {
    if (!ndviEnabled || ndviScenes.length < 2 || !displayedNdviSceneId) {
      return null;
    }
    if (ndviCompareEnabled && ndviCompareSceneId) {
      return ndviCompareActiveSlot === 'before'
        ? selectedNdviSceneId
        : ndviCompareSceneId;
    }
    if (ndviPlaying) {
      const chronological = [...ndviScenes].reverse();
      const idx = chronological.findIndex((s) => s.id === displayedNdviSceneId);
      if (idx === -1) return chronological[0]?.id ?? null;
      const nextIdx = idx >= chronological.length - 1 ? 0 : idx + 1;
      const nextId = chronological[nextIdx]?.id ?? null;
      return nextId !== displayedNdviSceneId ? nextId : null;
    }
    return null;
  }, [
    ndviEnabled,
    ndviScenes,
    displayedNdviSceneId,
    ndviCompareEnabled,
    ndviCompareSceneId,
    ndviCompareActiveSlot,
    selectedNdviSceneId,
    ndviPlaying,
  ]);

  // Harita kurulumu
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container,
        style: buildBaseMapStyle(),
        center: TURKEY_DEFAULT_CENTER,
        zoom: TURKEY_DEFAULT_ZOOM,
        minZoom: 4,
        maxZoom: 20,
        attributionControl: false,
      });
    } catch {
      setMapInitError(
        'Harita WebGL motoru bu ortamda başlatılamadı. Tarayıcı donanım hızlandırmasının açık olduğundan emin olun.',
      );
      return;
    }

    mapRef.current = map;

    map.addControl(
      new maplibregl.AttributionControl({ compact: true }),
      'bottom-right',
    );
    map.addControl(
      new maplibregl.ScaleControl({ maxWidth: 110, unit: 'metric' }),
      'bottom-left',
    );

    const handleLoad = () => {
      mapLoadedRef.current = true;

      // 1. Kayıtlı Tarla Parselleri Katmanları
      if (!map.getSource(FIELDS_SOURCE_ID)) {
        map.addSource(FIELDS_SOURCE_ID, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });

        // Komşu / Referans parseller (hafif dolgu + kesikli çizgi)
        map.addLayer({
          id: FIELDS_NEIGHBOR_FILL_LAYER_ID,
          type: 'fill',
          source: FIELDS_SOURCE_ID,
          filter: ['==', ['get', 'ownershipType'], 'neighbor'],
          paint: {
            'fill-color': '#ffffff',
            'fill-opacity': 0.1,
          },
        });

        map.addLayer({
          id: FIELDS_NEIGHBOR_LINE_LAYER_ID,
          type: 'line',
          source: FIELDS_SOURCE_ID,
          filter: ['==', ['get', 'ownershipType'], 'neighbor'],
          paint: {
            'line-color': '#f5f5f4',
            'line-width': 2,
            'line-dasharray': [3, 2],
            'line-opacity': 0.9,
          },
        });

        // Kendi & Kiralık Tarlalar (renkli yarı saydam dolgu + net dış çerçeve)
        map.addLayer({
          id: FIELDS_OWN_FILL_LAYER_ID,
          type: 'fill',
          source: FIELDS_SOURCE_ID,
          filter: ['!=', ['get', 'ownershipType'], 'neighbor'],
          paint: {
            'fill-color': ['get', 'color'],
            'fill-opacity': ['case', ['==', ['get', 'id'], ''], 0.4, 0.26],
          },
        });

        map.addLayer({
          id: FIELDS_OWN_CASING_LAYER_ID,
          type: 'line',
          source: FIELDS_SOURCE_ID,
          filter: ['!=', ['get', 'ownershipType'], 'neighbor'],
          paint: {
            'line-color': '#0c0a09',
            'line-width': 5,
            'line-opacity': 0.5,
          },
        });

        map.addLayer({
          id: FIELDS_OWN_LINE_LAYER_ID,
          type: 'line',
          source: FIELDS_SOURCE_ID,
          filter: ['!=', ['get', 'ownershipType'], 'neighbor'],
          paint: {
            'line-color': ['get', 'color'],
            'line-width': 2.8,
            'line-opacity': 0.98,
          },
        });

        map.addLayer({
          id: FIELDS_SELECTED_LINE_LAYER_ID,
          type: 'line',
          source: FIELDS_SOURCE_ID,
          filter: ['==', ['get', 'id'], ''],
          paint: {
            'line-color': '#fef08a',
            'line-width': 4,
            'line-opacity': 1,
          },
        });
      }

      // 2. Elle Çizim / Bölme Önizleme Katmanı
      if (!map.getSource(DRAW_SOURCE_ID)) {
        map.addSource(DRAW_SOURCE_ID, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });

        map.addLayer({
          id: DRAW_FILL_LAYER_ID,
          type: 'fill',
          source: DRAW_SOURCE_ID,
          filter: ['==', '$type', 'Polygon'],
          paint: {
            'fill-color': '#fbbf24',
            'fill-opacity': 0.28,
          },
        });

        map.addLayer({
          id: DRAW_LINE_LAYER_ID,
          type: 'line',
          source: DRAW_SOURCE_ID,
          filter: ['==', '$type', 'LineString'],
          paint: {
            'line-color': '#fbbf24',
            'line-width': 3,
            'line-dasharray': [2, 1.5],
          },
        });

        map.addLayer({
          id: DRAW_POINTS_LAYER_ID,
          type: 'circle',
          source: DRAW_SOURCE_ID,
          filter: ['==', '$type', 'Point'],
          paint: {
            'circle-radius': 6,
            'circle-color': '#ffffff',
            'circle-stroke-color': '#d97706',
            'circle-stroke-width': 2.5,
          },
        });
      }

      // 3. Canlı GPS Hassasiyet Halkası Katmanı
      if (!map.getSource(GPS_ACCURACY_SOURCE_ID)) {
        map.addSource(GPS_ACCURACY_SOURCE_ID, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });

        map.addLayer({
          id: GPS_ACCURACY_FILL_LAYER_ID,
          type: 'fill',
          source: GPS_ACCURACY_SOURCE_ID,
          paint: {
            'fill-color': '#3b82f6',
            'fill-opacity': 0.16,
          },
        });

        map.addLayer({
          id: GPS_ACCURACY_LINE_LAYER_ID,
          type: 'line',
          source: GPS_ACCURACY_SOURCE_ID,
          paint: {
            'line-color': '#2563eb',
            'line-opacity': 0.45,
            'line-width': 1.5,
          },
        });
      }

      setMapReadyTick((t) => t + 1);
    };

    const handleMove = () => {
      const center = map.getCenter();
      const zoom = map.getZoom();
      const currentBearing = map.getBearing();
      lastViewRef.current = {
        lng: center.lng,
        lat: center.lat,
        zoom,
        bearing: currentBearing,
      };
      if (coordsSpanRef.current) {
        coordsSpanRef.current.textContent = formatCoordinatesTR(
          center.lng,
          center.lat,
        );
      }
      if (zoomSpanRef.current) {
        zoomSpanRef.current.textContent = `Yakınlaştırma: ${zoom.toFixed(1)}x`;
      }
      if (compassIconRef.current) {
        compassIconRef.current.style.transform = `rotate(${-currentBearing}deg)`;
      }
      syncBlueDotHeadingVisual(currentBearing);
    };

    const handleMoveEnd = () => {
      // 60+ tarla olduğunda harita hareketi bitince görünür pencere etiketlerini yenile
      if (fieldsCountRef.current > MAX_VISIBLE_DOM_LABELS) {
        setViewportTick((t) => t + 1);
      }
    };

    const handleDragStart = () => {
      if (followUserRef.current) {
        setFollowUser(false);
      }
      // Mobilde harita sürüklenirken açık uydu çekmecesini otomatik ince alt çubuğa küçült
      if (
        ndviPanelExpandedRef.current &&
        typeof window !== 'undefined' &&
        window.innerWidth < 640
      ) {
        setNdviPanelExpanded(false);
      }
    };

    const handleMapClick = (event: maplibregl.MapMouseEvent) => {
      const mode = interactionModeRef.current;

      if (mode === 'draw') {
        const pt: [number, number] = [event.lngLat.lng, event.lngLat.lat];
        const next = [...drawPointsRef.current, pt];
        drawPointsRef.current = next;
        setDrawPoints(next);
        return;
      }

      if (mode === 'split') {
        const pt: [number, number] = [event.lngLat.lng, event.lngLat.lat];
        setSplitError(null);
        const targetField = splittingFieldRef.current;
        const next = [...drawPointsRef.current, pt];

        if (next.length < 2 || !targetField) {
          drawPointsRef.current = next;
          setDrawPoints(next);
          return;
        }

        const splitRes = splitPolygonByLine(
          targetField.geometry,
          next[0],
          next[1],
        );
        if (!splitRes) {
          drawPointsRef.current = [];
          setDrawPoints([]);
          setSplitError(
            'Kesme çizgisi tarlayı iki geçerli parçaya ayıramadı. Çok parçalı/boşluklu parseller veya bir doğrunun ikiden fazla kenarı kestiği girintili şekiller tek çizgiyle bölünemez; tarlanın bir kenarından diğer kenarına geçecek 2 nokta seçin.',
          );
          return;
        }

        // Yan etkileri state updater dışında ve senkron ref temizliğiyle tek seferde çalıştır
        interactionModeRef.current = 'view';
        splittingFieldRef.current = null;
        drawPointsRef.current = [];
        setDrawPoints([]);
        setInteractionMode('view');
        setSplittingField(null);
        onSplitFieldRef.current?.(targetField, splitRes[0], splitRes[1]);
        return;
      }

      // Normal görünüm modunda tıklanan parseli seç
      if (typeof map.queryRenderedFeatures === 'function') {
        const hitLayers = [FIELDS_OWN_FILL_LAYER_ID, FIELDS_NEIGHBOR_FILL_LAYER_ID].filter(
          (id) => Boolean(map.getLayer(id)),
        );
        if (hitLayers.length > 0) {
          const features = map.queryRenderedFeatures(event.point, {
            layers: hitLayers,
          });
          const hitId = features[0]?.properties?.id;
          if (typeof hitId === 'string') {
            onSelectFieldRef.current?.(hitId);
            return;
          }
        }
      }
    };

    map.on('load', handleLoad);
    map.on('move', handleMove);
    map.on('moveend', handleMoveEnd);
    map.on('rotate', handleMove);
    map.on('dragstart', handleDragStart);
    map.on('click', handleMapClick);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        map.resize();
      });
      resizeObserver.observe(container);
    }

    return () => {
      resizeObserver?.disconnect();
      fieldLabelMarkersMapRef.current.forEach(({ marker }) => marker.remove());
      fieldLabelMarkersMapRef.current.clear();
      drawVertexMarkersRef.current.forEach((m) => m.remove());
      drawVertexMarkersRef.current = [];
      drawEdgeMarkersRef.current.forEach((m) => m.remove());
      drawEdgeMarkersRef.current = [];
      blueDotMarkerRef.current?.remove();
      blueDotMarkerRef.current = null;
      blueDotElementsRef.current = null;
      lastFollowedCenterRef.current = null;
      ndviFramePoolRef.current.clear();
      prevVisibleNdviKeyRef.current = null;
      mapLoadedRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Çizim/Bölme modunda harita imlecini artı (crosshair) yap
  useEffect(() => {
    const map = mapRef.current;
    if (!map || typeof map.getCanvas !== 'function') return;
    const canvas = map.getCanvas();
    if (canvas) {
      canvas.style.cursor = interactionMode === 'view' ? '' : 'crosshair';
    }
  }, [interactionMode, mapReadyTick]);

  // Katman değişimi (Hibrit / Saf Uydu / Sokak)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;

    const visibilityMap = getLayerVisibilityMap(activeLayer);
    for (const [layerName, visibility] of Object.entries(visibilityMap)) {
      if (map.getLayer(layerName)) {
        map.setLayoutProperty(layerName, 'visibility', visibility);
      }
    }
  }, [activeLayer, mapReadyTick]);

  // 1) Tarla poligon GeoJSON verisini yalnızca tarlalar veya renk modu değiştiğinde yükle
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    const source = map.getSource(FIELDS_SOURCE_ID) as
      | maplibregl.GeoJSONSource
      | undefined;
    if (source) {
      source.setData(fieldsToFeatureCollection(fields, colorMode));
    }
  }, [fields, colorMode, mapReadyTick]);

  // Harita sekmesine geri dönüldüğünde gizliyken değişmiş olabilecek pencere boyutunu WebGL canvas'a yansıt
  useEffect(() => {
    if (!isVisible) return;
    const map = mapRef.current;
    if (!map || typeof map.resize !== 'function') return;
    if (typeof requestAnimationFrame === 'function') {
      const id = requestAnimationFrame(() => map.resize());
      return () => cancelAnimationFrame(id);
    }
    map.resize();
  }, [isVisible]);

  // 2) Tarla etiket işaretçilerini görünür alan kırpması + artımlı diff (60+ tarlada titreşimsiz) ile yönet
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const existingMap = fieldLabelMarkersMapRef.current;

    if (!showFieldLabels || fields.length === 0) {
      existingMap.forEach(({ marker }) => marker.remove());
      existingMap.clear();
      return;
    }

    let bounds: MapViewportBounds | null = null;
    if (
      fields.length > MAX_VISIBLE_DOM_LABELS &&
      typeof map.getBounds === 'function'
    ) {
      const b = map.getBounds();
      if (b) {
        bounds = {
          west: b.getWest(),
          south: b.getSouth(),
          east: b.getEast(),
          north: b.getNorth(),
        };
      }
    }

    const visibleFields = selectVisibleFieldsForLabels(
      fields,
      selectedFieldIdRef.current,
      bounds,
    );
    const visibleById = new Map(visibleFields.map((f) => [f.id, f]));

    // Görünümden çıkan veya adı/rengi/alanı değişen etiketleri kaldır
    for (const [id, entry] of Array.from(existingMap.entries())) {
      const nextField = visibleById.get(id);
      if (!nextField || getFieldLabelSignature(nextField, colorMode) !== entry.signature) {
        entry.marker.remove();
        existingMap.delete(id);
      } else {
        // Değişmeyen etiket aynı DOM düğümünde kalır; yalnızca güncel field referansını yenile
        entry.field = nextField;
      }
    }

    // Yalnızca yeni giren veya değişip yeniden oluşturulan etiketleri ekle
    visibleFields.forEach((field) => {
      if (existingMap.has(field.id)) return;
      const fieldId = field.id;
      const { containerEl, buttonEl } = createFieldLabelElement(
        field,
        fieldId === selectedFieldIdRef.current,
        colorMode,
        () => {
          if (interactionModeRef.current !== 'view') return;
          const latest = existingMap.get(fieldId)?.field ?? field;
          onSelectFieldRef.current?.(fieldId);
          focusOnField(latest);
        },
      );
      const marker = new maplibregl.Marker({
        element: containerEl,
        anchor: 'center',
      })
        .setLngLat(field.center)
        .addTo(map);
      existingMap.set(fieldId, {
        marker,
        el: buttonEl,
        field,
        signature: getFieldLabelSignature(field, colorMode),
      });
    });
  }, [
    fields,
    colorMode,
    showFieldLabels,
    mapReadyTick,
    viewportTick,
    focusOnField,
  ]);

  // 3) Tarla seçimi değiştiğinde tüm GeoJSON ve etiketleri yeniden kurmadan O(1) GPU filtresi + sınıf güncelle
  useEffect(() => {
    const map = mapRef.current;
    if (map && mapLoadedRef.current) {
      const targetId = selectedFieldId ?? '';
      if (
        typeof map.setFilter === 'function' &&
        map.getLayer(FIELDS_SELECTED_LINE_LAYER_ID)
      ) {
        map.setFilter(FIELDS_SELECTED_LINE_LAYER_ID, ['==', ['get', 'id'], targetId]);
      }
      if (
        typeof map.setPaintProperty === 'function' &&
        map.getLayer(FIELDS_OWN_FILL_LAYER_ID)
      ) {
        map.setPaintProperty(FIELDS_OWN_FILL_LAYER_ID, 'fill-opacity', [
          'case',
          ['==', ['get', 'id'], targetId],
          ndviEnabled ? 0.08 : 0.4,
          ndviEnabled ? 0.05 : 0.26,
        ]);
      }
    }

    fieldLabelMarkersMapRef.current.forEach(({ el, field }, id) => {
      el.className = getFieldLabelClassName(field, id === selectedFieldId);
    });
  }, [selectedFieldId, ndviEnabled, mapReadyTick]);

  // 4) Sentinel-2 çoklu kare (frame pool) raster katmanları — sıçrama/yanıp sönme olmadan önden yükleme
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;

    const removeAllFrames = () => {
      ndviFramePoolRef.current.forEach(({ layerId, sourceId }) => {
        if (typeof map.removeLayer === 'function' && map.getLayer(layerId)) {
          map.removeLayer(layerId);
        }
        if (typeof map.removeSource === 'function' && map.getSource(sourceId)) {
          map.removeSource(sourceId);
        }
      });
      ndviFramePoolRef.current.clear();
      prevVisibleNdviKeyRef.current = null;
    };

    if (!ndviEnabled || !displayedNdviSceneId) {
      removeAllFrames();
      setNdviFrameLoading(false);
      return;
    }

    // Katman türü (NDVI / NDMI / NDRE / Gerçek) değiştiyse farklı indekse ait eski kareleri temizle
    const activePrefix = `${ndviIndexId}::`;
    for (const [key, entry] of Array.from(ndviFramePoolRef.current.entries())) {
      if (!key.startsWith(activePrefix)) {
        if (typeof map.removeLayer === 'function' && map.getLayer(entry.layerId)) {
          map.removeLayer(entry.layerId);
        }
        if (typeof map.removeSource === 'function' && map.getSource(entry.sourceId)) {
          map.removeSource(entry.sourceId);
        }
        ndviFramePoolRef.current.delete(key);
        if (prevVisibleNdviKeyRef.current === key) {
          prevVisibleNdviKeyRef.current = null;
        }
      }
    }

    const beforeLayer = map.getLayer(NDVI_MASK_LAYER_ID)
      ? NDVI_MASK_LAYER_ID
      : map.getLayer(FIELDS_NEIGHBOR_FILL_LAYER_ID)
        ? FIELDS_NEIGHBOR_FILL_LAYER_ID
        : undefined;

    const ensureFrame = (sceneId: string, initialOpacity: number) => {
      const key = `${ndviIndexId}::${sceneId}`;
      const existing = ndviFramePoolRef.current.get(key);
      if (
        existing &&
        map.getSource(existing.sourceId) &&
        map.getLayer(existing.layerId)
      ) {
        return { key, ...existing };
      }

      const safeId = sceneId.replace(/[^a-zA-Z0-9_-]/g, '_');
      const sourceId = `${NDVI_FRAME_SOURCE_PREFIX}${ndviIndexId}-${safeId}`;
      const layerId = `${NDVI_FRAME_LAYER_PREFIX}${ndviIndexId}-${safeId}`;

      if (!map.getSource(sourceId)) {
        map.addSource(sourceId, {
          type: 'raster',
          tiles: [buildSatelliteTileUrlTemplate(sceneId, ndviIndexId)],
          tileSize: 256,
          minzoom: 5,
          maxzoom: 16,
          attribution: 'ESA Copernicus Sentinel-2 • Microsoft Planetary Computer',
        });
      }
      if (!map.getLayer(layerId)) {
        map.addLayer(
          {
            id: layerId,
            type: 'raster',
            source: sourceId,
            paint: {
              'raster-opacity': initialOpacity,
              'raster-fade-duration': 150,
            },
          },
          beforeLayer,
        );
      }

      const entry = { sourceId, layerId };
      ndviFramePoolRef.current.set(key, entry);
      return { key, ...entry };
    };

    const activeFrame = ensureFrame(displayedNdviSceneId, ndviOpacity);
    const preloadFrame =
      preloadNdviSceneId && preloadNdviSceneId !== displayedNdviSceneId
        ? ensureFrame(preloadNdviSceneId, 0.01)
        : null;

    // Aktif kareyi en üste taşı (önceki kare yüklü değilken altta kalarak boşluk/yanıp sönmeyi önler)
    if (typeof map.moveLayer === 'function' && map.getLayer(activeFrame.layerId)) {
      map.moveLayer(activeFrame.layerId, beforeLayer);
    }

    const canCheckLoaded = typeof map.isSourceLoaded === 'function';
    const isAlreadyLoaded = canCheckLoaded
      ? Boolean(map.isSourceLoaded(activeFrame.sourceId))
      : true;
    const prevKey = prevVisibleNdviKeyRef.current;

    const applyOpacities = (hidePrevious: boolean) => {
      if (typeof map.setPaintProperty !== 'function') return;
      ndviFramePoolRef.current.forEach((entry, key) => {
        if (!map.getLayer(entry.layerId)) return;
        let nextOpacity = 0;
        if (key === activeFrame.key) {
          nextOpacity = ndviOpacity;
        } else if (!hidePrevious && prevKey && key === prevKey) {
          // Yeni kare inene kadar bir önceki kareyi altta tut -> beyaz/boş ekran sıçraması olmaz
          nextOpacity = ndviOpacity;
        } else if (preloadFrame && key === preloadFrame.key) {
          // %1 görünmez opaklık MapLibre'nin N+1 karolarını arka planda önden indirmesini sağlar
          nextOpacity = 0.01;
        }
        map.setPaintProperty(entry.layerId, 'raster-opacity', nextOpacity);
      });
    };

    applyOpacities(isAlreadyLoaded);
    setNdviFrameLoading(!isAlreadyLoaded);

    if (isAlreadyLoaded) {
      prevVisibleNdviKeyRef.current = activeFrame.key;
      return;
    }

    let cancelled = false;
    const handleLoaded = () => {
      if (cancelled) return;
      if (!canCheckLoaded || map.isSourceLoaded(activeFrame.sourceId)) {
        setNdviFrameLoading(false);
        prevVisibleNdviKeyRef.current = activeFrame.key;
        applyOpacities(true);
        map.off?.('sourcedata', handleLoaded);
        map.off?.('idle', handleLoaded);
      }
    };

    map.on('sourcedata', handleLoaded);
    map.on('idle', handleLoaded);
    const fallbackTimer = window.setTimeout(() => {
      if (cancelled) return;
      setNdviFrameLoading(false);
      prevVisibleNdviKeyRef.current = activeFrame.key;
      applyOpacities(true);
    }, NDVI_FRAME_LOAD_TIMEOUT_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(fallbackTimer);
      map.off?.('sourcedata', handleLoaded);
      map.off?.('idle', handleLoaded);
    };
  }, [
    ndviEnabled,
    displayedNdviSceneId,
    preloadNdviSceneId,
    ndviIndexId,
    ndviOpacity,
    mapReadyTick,
  ]);

  // 4b) Yükleme-duyarlı sezon filmi oynatıcısı:
  // Mevcut uydu görüntüsü TAM YÜKLENDİKTEN sonra 1.1 sn gösterir ve sıradaki (önden yüklenmiş) tarihe geçer
  useEffect(() => {
    if (
      !ndviEnabled ||
      !isVisible ||
      !ndviPlaying ||
      ndviScenes.length < 2 ||
      !selectedNdviSceneId
    ) {
      return;
    }

    const map = mapRef.current;
    const chronological = [...ndviScenes].reverse();
    const activeKey = `${ndviIndexId}::${selectedNdviSceneId}`;
    const activeSourceId = ndviFramePoolRef.current.get(activeKey)?.sourceId;
    const canCheckLoaded = Boolean(
      map && activeSourceId && typeof map.isSourceLoaded === 'function',
    );

    let cancelled = false;
    let holdTimer: number | null = null;
    let maxWaitTimer: number | null = null;

    const advanceToNext = () => {
      if (cancelled) return;
      setSelectedNdviSceneId((prev) => {
        const curIdx = chronological.findIndex((s) => s.id === prev);
        const nextIdx =
          curIdx === -1 || curIdx >= chronological.length - 1 ? 0 : curIdx + 1;
        return chronological[nextIdx].id;
      });
    };

    const startHoldCountdown = () => {
      if (cancelled || holdTimer !== null) return;
      if (maxWaitTimer !== null) {
        window.clearTimeout(maxWaitTimer);
        maxWaitTimer = null;
      }
      setNdviFrameLoading(false);
      holdTimer = window.setTimeout(advanceToNext, NDVI_PLAYBACK_HOLD_MS);
    };

    if (!canCheckLoaded || map!.isSourceLoaded(activeSourceId!)) {
      startHoldCountdown();
      return () => {
        cancelled = true;
        if (holdTimer !== null) window.clearTimeout(holdTimer);
      };
    }

    setNdviFrameLoading(true);
    const onMapReady = () => {
      if (cancelled) return;
      if (map!.isSourceLoaded(activeSourceId!)) {
        map!.off?.('sourcedata', onMapReady);
        map!.off?.('idle', onMapReady);
        startHoldCountdown();
      }
    };

    map!.on('sourcedata', onMapReady);
    map!.on('idle', onMapReady);
    // Tek bir karoda sunucu gecikmesi olursa oynatma donmasın
    maxWaitTimer = window.setTimeout(() => {
      map!.off?.('sourcedata', onMapReady);
      map!.off?.('idle', onMapReady);
      startHoldCountdown();
    }, NDVI_FRAME_LOAD_TIMEOUT_MS);

    return () => {
      cancelled = true;
      if (holdTimer !== null) window.clearTimeout(holdTimer);
      if (maxWaitTimer !== null) window.clearTimeout(maxWaitTimer);
      map!.off?.('sourcedata', onMapReady);
      map!.off?.('idle', onMapReady);
    };
  }, [
    ndviEnabled,
    isVisible,
    ndviPlaying,
    ndviScenes,
    selectedNdviSceneId,
    ndviIndexId,
    mapReadyTick,
  ]);

  // Kendi parsellerine odaklanma maskesi (parsel dışı alanı hafifçe karartır, tolerance: 0 ile keskin sınır)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;

    const removeMask = () => {
      if (typeof map.removeLayer === 'function' && map.getLayer(NDVI_MASK_LAYER_ID)) {
        map.removeLayer(NDVI_MASK_LAYER_ID);
      }
      if (typeof map.removeSource === 'function' && map.getSource(NDVI_MASK_SOURCE_ID)) {
        map.removeSource(NDVI_MASK_SOURCE_ID);
      }
    };

    if (!ndviEnabled || !ndviFocusParcels || !hasOwnParcels) {
      removeMask();
      return;
    }

    const maskData = buildParcelFocusMaskGeoJson(fields);
    if (maskData.features.length === 0) {
      removeMask();
      return;
    }

    const existingSource = map.getSource(NDVI_MASK_SOURCE_ID) as
      | maplibregl.GeoJSONSource
      | undefined;
    if (existingSource && typeof existingSource.setData === 'function') {
      existingSource.setData(maskData);
      return;
    }

    removeMask();
    map.addSource(NDVI_MASK_SOURCE_ID, {
      type: 'geojson',
      data: maskData,
      tolerance: 0,
      buffer: 128,
    });
    const beforeLayer = map.getLayer(FIELDS_NEIGHBOR_FILL_LAYER_ID)
      ? FIELDS_NEIGHBOR_FILL_LAYER_ID
      : undefined;
    map.addLayer(
      {
        id: NDVI_MASK_LAYER_ID,
        type: 'fill',
        source: NDVI_MASK_SOURCE_ID,
        paint: {
          'fill-color': '#0c1110',
          'fill-opacity': 0.58,
          'fill-antialias': false,
        },
      },
      beforeLayer,
    );
  }, [ndviEnabled, ndviFocusParcels, hasOwnParcels, fields, mapReadyTick]);

  // Seçili tarlaya dışarıdan odaklanma isteği (yeni yükleme veya "Haritada Gör")
  useEffect(() => {
    if (focusNonce === 0 || !selectedField) return;
    focusOnField(selectedField);
  }, [focusNonce, selectedField, focusOnField]);

  // Çizim / Bölme önizleme noktalarını haritaya yansıt
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    const drawSource = map.getSource(DRAW_SOURCE_ID) as
      | maplibregl.GeoJSONSource
      | undefined;
    if (drawSource) {
      drawSource.setData(buildDrawPreviewGeoJson(drawPoints, interactionMode));
    }
  }, [drawPoints, interactionMode, mapReadyTick]);

  // Elle çizim modunda sürüklenebilir köşe tutamaçları ve canlı kenar uzunluğu etiketleri
  useEffect(() => {
    const map = mapRef.current;
    drawVertexMarkersRef.current.forEach((m) => m.remove());
    drawVertexMarkersRef.current = [];
    drawEdgeMarkersRef.current.forEach((m) => m.remove());
    drawEdgeMarkersRef.current = [];

    if (!map || interactionMode !== 'draw' || drawPoints.length === 0) return;

    // Kenar uzunluğu etiketleri
    const edgeElements: HTMLDivElement[] = [];
    drawEdgeStats.edges.forEach((edge) => {
      const edgeEl = createEdgeLengthElement(edge.label);
      const edgeMarker = new maplibregl.Marker({
        element: edgeEl,
        anchor: 'center',
      })
        .setLngLat(edge.midpoint)
        .addTo(map);
      drawEdgeMarkersRef.current.push(edgeMarker);
      edgeElements.push(edgeEl);
    });

    // Sürüklenebilir köşe tutamaçları
    drawPoints.forEach((pt, idx) => {
      const vertexEl = createDrawVertexElement(idx);
      const marker = new maplibregl.Marker({
        element: vertexEl,
        draggable: true,
        anchor: 'center',
      })
        .setLngLat(pt)
        .addTo(map);

      if (typeof marker.on === 'function') {
        marker.on('drag', () => {
          if (typeof marker.getLngLat !== 'function') return;
          const pos = marker.getLngLat();
          const livePoints = drawPointsRef.current.map((p, i) =>
            i === idx ? ([pos.lng, pos.lat] as [number, number]) : p,
          );
          if (mapLoadedRef.current) {
            const drawSource = map.getSource(DRAW_SOURCE_ID) as
              | maplibregl.GeoJSONSource
              | undefined;
            if (drawSource) {
              drawSource.setData(buildDrawPreviewGeoJson(livePoints, 'draw'));
            }
          }
          const liveEdges = calculatePolygonEdges(livePoints, livePoints.length >= 3).edges;
          liveEdges.forEach((edge, eIdx) => {
            const edgeMarker = drawEdgeMarkersRef.current[eIdx];
            const edgeEl = edgeElements[eIdx];
            if (edgeMarker && edgeEl) {
              edgeMarker.setLngLat(edge.midpoint);
              edgeEl.textContent = edge.label;
            }
          });
        });

        marker.on('dragend', () => {
          if (typeof marker.getLngLat !== 'function') return;
          const pos = marker.getLngLat();
          setDrawPoints((prev) =>
            prev.map((p, i) => (i === idx ? ([pos.lng, pos.lat] as [number, number]) : p)),
          );
        });
      }

      drawVertexMarkersRef.current.push(marker);
    });
  }, [drawPoints, drawEdgeStats, interactionMode, mapReadyTick]);

  // Canlı GPS Mavi Nokta, Hareket Yön Oku ve Hassasiyet Halkası güncellemesi
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !position) return;

    const lngLat: [number, number] = [position.lng, position.lat];

    if (!blueDotMarkerRef.current) {
      const elements = createBlueDotElement();
      blueDotElementsRef.current = elements;
      blueDotMarkerRef.current = new maplibregl.Marker({
        element: elements.wrapper,
        anchor: 'center',
      })
        .setLngLat(lngLat)
        .addTo(map);
    } else {
      blueDotMarkerRef.current.setLngLat(lngLat);
    }

    // Hareket yön okunu güncelle (dururken gizli, hareket hâlindeyken harita dönüş telafisiyle döner)
    blueDotHeadingStateRef.current.isMoving = position.isMoving;
    blueDotHeadingStateRef.current.heading = position.resolvedHeading;
    if (!position.isMoving) {
      blueDotHeadingStateRef.current.continuousVisualAngle = null;
    }
    syncBlueDotHeadingVisual(lastViewRef.current.bearing);

    if (mapLoadedRef.current) {
      const accuracySource = map.getSource(GPS_ACCURACY_SOURCE_ID) as
        | maplibregl.GeoJSONSource
        | undefined;
      if (accuracySource) {
        const circleGeometry = createAccuracyCirclePolygon(lngLat, position.accuracy);
        accuracySource.setData({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {},
              geometry: circleGeometry,
            },
          ],
        });
      }
    }

    // Takip modunda kamera yalnızca anlamlı yer değiştirmede (≥ 8 m) kayar; 1–3 m GPS gürültüsünde harita oynamaz
    if (
      followUser &&
      shouldRecenterFollowCamera(lastFollowedCenterRef.current, lngLat, 8)
    ) {
      lastFollowedCenterRef.current = lngLat;
      const targetZoom = Math.max(map.getZoom(), 16);
      map.easeTo({
        center: lngLat,
        zoom: targetZoom,
        duration: 600,
      });
    }
  }, [position, followUser, syncBlueDotHeadingVisual]);

  const handleLocateClick = useCallback(() => {
    setFollowUser(true);
    lastFollowedCenterRef.current = null;
    if (status === 'watching' && position && mapRef.current) {
      const lngLat: [number, number] = [position.lng, position.lat];
      lastFollowedCenterRef.current = lngLat;
      mapRef.current.flyTo({
        center: lngLat,
        zoom: Math.max(mapRef.current.getZoom(), 16.5),
        duration: 900,
      });
      return;
    }
    startTracking();
  }, [status, position, startTracking]);

  const handleZoomIn = useCallback(() => {
    mapRef.current?.zoomIn({ duration: 250 });
  }, []);

  const handleZoomOut = useCallback(() => {
    mapRef.current?.zoomOut({ duration: 250 });
  }, []);

  const handleResetNorth = useCallback(() => {
    mapRef.current?.easeTo({ bearing: 0, pitch: 0, duration: 350 });
  }, []);

  const handleResetTurkeyView = useCallback(() => {
    setFollowUser(false);
    mapRef.current?.flyTo({
      center: TURKEY_DEFAULT_CENTER,
      zoom: TURKEY_DEFAULT_ZOOM,
      bearing: 0,
      pitch: 0,
      duration: 850,
    });
  }, []);

  const handleStartManualDraw = useCallback(() => {
    onSelectField?.(null);
    splittingFieldRef.current = null;
    drawPointsRef.current = [];
    interactionModeRef.current = 'draw';
    setSplittingField(null);
    setSplitError(null);
    setDrawPoints([]);
    setInteractionMode('draw');
  }, [onSelectField]);

  const handleStartSplit = useCallback(
    (field: Field) => {
      splittingFieldRef.current = field;
      drawPointsRef.current = [];
      interactionModeRef.current = 'split';
      setSplittingField(field);
      setSplitError(null);
      setDrawPoints([]);
      setInteractionMode('split');
      focusOnField(field);
    },
    [focusOnField],
  );

  const handleCompleteManualDraw = useCallback(() => {
    if (drawPoints.length < 3) return;
    const geometry: PolygonGeometry = {
      type: 'Polygon',
      coordinates: [[...drawPoints, drawPoints[0]]],
    };
    const areaDekar = calculateAreaDekar(geometry);
    if (!Number.isFinite(areaDekar) || areaDekar < MIN_MANUAL_DRAW_AREA_DEKAR) {
      return;
    }
    const parcel: ParsedParcel = {
      suggestedName: `Yeni Tarla ${fields.length + 1}`,
      tkgmInfo: {},
      geometry,
      calculatedAreaDekar: areaDekar,
      center: calculateCenter(geometry),
    };
    interactionModeRef.current = 'view';
    drawPointsRef.current = [];
    setInteractionMode('view');
    setDrawPoints([]);
    onFinishManualDraw?.(parcel);
  }, [drawPoints, fields.length, onFinishManualDraw]);

  const handleCancelInteraction = useCallback(() => {
    interactionModeRef.current = 'view';
    drawPointsRef.current = [];
    splittingFieldRef.current = null;
    setInteractionMode('view');
    setDrawPoints([]);
    setSplittingField(null);
    setSplitError(null);
  }, []);

  return (
    <div
      data-testid="farm-map-root"
      data-active-layer={activeLayer}
      data-color-mode={colorMode}
      data-show-labels={String(showFieldLabels)}
      data-interaction-mode={interactionMode}
      className="relative h-full w-full overflow-hidden bg-stone-900"
    >
      {/* Harita Canvas Alanı */}
      <div
        ref={containerRef}
        data-testid="farm-map-canvas"
        className="h-full w-full"
        aria-label="TarlaMetri etkileşimli uydu haritası"
      />

      {/* WebGL Başlatılamazsa Güvenli Bilgilendirme */}
      {mapInitError && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-emerald-950/90 p-6 text-center text-white">
          <div className="max-w-md rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur">
            <p className="text-sm font-semibold text-amber-300">Harita Yüklenemedi</p>
            <p className="mt-1.5 text-xs leading-relaxed text-emerald-100">
              {mapInitError}
            </p>
          </div>
        </div>
      )}

      {/* Harita gizliyken (başka sekmedeyken) yalnızca WebGL canvas canlı kalır; HUD/panel DOM'u gizli çakışma yaratmaz */}
      {isVisible && (
        <>
          {/* Üst Orta Bildirim Alanı: Hangi Tarladayım & GPS Hata Uyarısı */}
          <div className="pointer-events-none absolute left-3 right-14 top-14 z-20 flex flex-col items-center gap-2 sm:inset-x-16 sm:top-16 xl:top-3">
            <FieldDetectionBanner
              detectedField={detectedField}
              onQuickAction={onQuickActionForField}
            />
            <LocationErrorToast error={error} onDismiss={clearError} />
          </div>

          {/* Üst Harita Araç Çubuğu:
              - Mobilde (< sm): Sol üstte Parsel Yükle + Elle Çiz + Ara; sağ en üst köşede Ürün Lejandı ve onun hemen altında sağa yaslı alt alta 4 kontrol butonu
              - Tablet/Masaüstünde (>= sm): Sol/sağ tek esnek satır, sağda 4 buton yatay ve lejand/NDVI altta */}
          <div
            data-testid="map-top-controls"
            className="pointer-events-none absolute inset-x-3 top-3 z-20 flex items-start justify-between gap-2 sm:flex-wrap"
          >
            {/* Sol Grup: TKGM / Parsel Yükle + Elle Çiz + Köy/İlçe Arama */}
            <div className="pointer-events-auto relative z-30 flex min-w-0 items-center gap-1.5 sm:max-w-full sm:flex-wrap sm:gap-2">
              {onOpenImport && (
                <button
                  type="button"
                  onClick={onOpenImport}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-emerald-700/30 bg-emerald-800/95 px-2.5 text-[11px] font-semibold text-white shadow-md backdrop-blur transition hover:bg-emerald-700 active:scale-[0.98] sm:h-10 sm:gap-2 sm:px-3.5 sm:text-xs"
                >
                  <Upload className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  <span className="hidden sm:inline">TKGM / Parsel Yükle</span>
                  <span className="sm:hidden">Parsel Yükle</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleStartManualDraw}
                aria-label="Haritada elle tarla çiz"
                title="Haritada Elle Sınır Çiz"
                className={[
                  'inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold shadow-md backdrop-blur transition active:scale-[0.98] sm:h-10 sm:w-10 md:w-auto md:px-3',
                  interactionMode === 'draw'
                    ? 'border-amber-400 bg-amber-400 text-emerald-950'
                    : 'border-stone-200/90 bg-white/95 text-stone-800 hover:bg-white',
                ].join(' ')}
              >
                <PenTool className="h-4 w-4" aria-hidden="true" />
                <span className="hidden md:inline">Elle Çiz</span>
              </button>

              <MapPlaceSearch onSelectPlace={handleSelectSearchPlace} />
            </div>

            {/* Sağ Grup: Mobilde en üstte Ürün Lejandı + hemen altında sağa yaslı alt alta 4 buton; masaüstünde 4 buton yatay + altta lejand */}
            <div className="pointer-events-none relative z-20 ml-auto flex shrink-0 flex-col items-end gap-1.5 sm:gap-2">
              {/* Canlı Ürün Renk Lejandı: Mobilde sağ en üst köşede (order-1), masaüstünde 4 butonun altında (sm:order-2) */}
              {!ndviEnabled && colorMode === 'crop' && cropLegendItems.length > 0 && (
                <div
                  data-testid="crop-color-legend"
                  className="pointer-events-auto order-1 w-max max-w-[min(150px,calc(100vw-12.5rem))] rounded-xl border border-stone-200/80 bg-white/92 p-2 shadow-md backdrop-blur sm:order-2 sm:absolute sm:right-0 sm:top-full sm:z-10 sm:mt-2 sm:max-w-[200px] sm:p-2.5"
                >
                  <p className="text-[9.5px] font-bold uppercase tracking-wider text-stone-500 sm:text-[10px]">
                    Ürün Lejandı
                  </p>
                  <ul className="mt-1 max-h-28 space-y-0.5 overflow-y-auto sm:mt-1.5 sm:max-h-60 sm:space-y-1">
                    {cropLegendItems.map((item) => (
                      <li
                        key={item.label}
                        className="flex items-center justify-between gap-1.5 text-[10px] sm:gap-2 sm:text-[11px]"
                      >
                        <span className="flex min-w-0 items-center gap-1 font-medium text-stone-800 sm:gap-1.5">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full ring-1 ring-black/15 sm:h-2.5 sm:w-2.5"
                            style={{ backgroundColor: item.color }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className="shrink-0 font-semibold text-stone-600">
                          {item.totalDekar.toLocaleString('tr-TR')} da
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 4 Kontrol Butonu: Mobilde sağa yaslı alt alta (flex-col, order-2), masaüstünde yatay (sm:flex-row, sm:order-1) */}
              <div
                data-testid="map-right-toolbar"
                className="pointer-events-auto order-2 flex flex-col items-end gap-1.5 sm:order-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-2"
              >
                <button
                  type="button"
                  onClick={() => setShowFieldLabels((prev) => !prev)}
                  aria-label="Tarla etiketlerini göster veya gizle"
                  aria-pressed={showFieldLabels}
                  title={
                    showFieldLabels
                      ? 'Tarla isim ve dekar etiketlerini gizle'
                      : 'Tarla isim ve dekar etiketlerini göster'
                  }
                  className={[
                    'flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold shadow-md backdrop-blur transition active:scale-[0.98] sm:h-10 sm:w-10 lg:w-auto lg:px-3',
                    showFieldLabels
                      ? 'border-emerald-300 bg-emerald-50/95 text-emerald-950 hover:bg-emerald-100'
                      : 'border-stone-200/90 bg-white/95 text-stone-600 hover:bg-white',
                  ].join(' ')}
                >
                  <Tag
                    className={showFieldLabels ? 'h-4 w-4 text-emerald-700' : 'h-4 w-4 text-stone-400'}
                    aria-hidden="true"
                  />
                  <span className="hidden lg:inline">Etiketler</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setColorMode((prev) => (prev === 'crop' ? 'custom' : 'crop'))
                  }
                  aria-label="Ürüne göre renklendirme modunu değiştir"
                  aria-pressed={colorMode === 'crop'}
                  title={
                    colorMode === 'crop'
                      ? 'Aktif: Ürüne Göre Renklendir (Özel renge geçmek için tıklayın)'
                      : 'Aktif: Özel Tarla Rengi (Ürüne göre renklendirmek için tıklayın)'
                  }
                  className={[
                    'flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold shadow-md backdrop-blur transition active:scale-[0.98] sm:h-10 sm:w-auto sm:px-3',
                    colorMode === 'crop'
                      ? 'border-amber-300 bg-amber-50/95 text-amber-950 hover:bg-amber-100'
                      : 'border-stone-200/90 bg-white/95 text-stone-700 hover:bg-white',
                  ].join(' ')}
                >
                  <Palette className="h-4 w-4 text-amber-600" aria-hidden="true" />
                  <span className="hidden sm:inline">
                    {colorMode === 'crop' ? 'Ürüne Göre' : 'Özel Renk'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="map-ndvi-toggle-btn"
                  onClick={handleToggleNdvi}
                  aria-label="Uydu bitki sağlığı (NDVI) katmanını aç veya kapat"
                  aria-pressed={ndviEnabled}
                  title="Sentinel-2 Uydu Bitki Sağlığı (NDVI) Haritası"
                  className={[
                    'flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold shadow-md backdrop-blur transition active:scale-[0.98] sm:h-10 sm:w-auto sm:px-3',
                    ndviEnabled
                      ? 'border-emerald-600 bg-emerald-700 text-white hover:bg-emerald-800'
                      : 'border-stone-200/90 bg-white/95 text-stone-700 hover:bg-white',
                  ].join(' ')}
                >
                  <Satellite
                    className={ndviEnabled ? 'h-4 w-4 text-amber-300' : 'h-4 w-4 text-emerald-700'}
                    aria-hidden="true"
                  />
                  <span className="hidden sm:inline">NDVI</span>
                </button>

                <LayerSwitcher activeLayer={activeLayer} onSelectLayer={setActiveLayer} />
              </div>
            </div>
          </div>

          {/* Uydu Katmanı Kontrolü: Mobilde altta ince tek satır çubuk / alttan açılır çekmece, masaüstünde sağ üst (zoom butonlarının solunda) */}
          {ndviEnabled && (
            <div
              data-testid="ndvi-overlay-container"
              className={[
                'pointer-events-auto absolute inset-x-2 bottom-2 sm:inset-x-auto sm:bottom-auto sm:right-[62px] sm:top-[60px]',
                ndviPanelExpanded ? 'z-30 sm:z-20' : 'z-20',
                selectedField ? 'hidden sm:block' : '',
              ].join(' ')}
            >
              <NdviOverlayControl
                scenes={ndviScenes}
                selectedSceneId={selectedNdviSceneId}
                indexId={ndviIndexId}
                opacity={ndviOpacity}
                loading={ndviLoading}
                error={ndviError}
                expanded={ndviPanelExpanded}
                isPlaying={ndviPlaying}
                frameLoading={ndviFrameLoading}
                focusOwnParcels={ndviFocusParcels}
                hasOwnParcels={hasOwnParcels}
                compareEnabled={ndviCompareEnabled}
                compareSceneId={ndviCompareSceneId}
                compareActiveSlot={ndviCompareActiveSlot}
                onToggleExpanded={() => setNdviPanelExpanded((prev) => !prev)}
                onSelectScene={(id) => {
                  setNdviPlaying(false);
                  setSelectedNdviSceneId(id);
                  setNdviCompareActiveSlot('after');
                }}
                onSelectIndex={(nextIdx) => setNdviIndexId(nextIdx)}
                onChangeOpacity={setNdviOpacity}
                onTogglePlay={() => {
                  const next = !ndviPlaying;
                  setNdviCompareEnabled(false);
                  setNdviCompareActiveSlot('after');
                  setNdviPlaying(next);
                  if (next && isMobileViewport()) {
                    setNdviPanelExpanded(false);
                  }
                }}
                onToggleFocusOwnParcels={() => {
                  const next = !ndviFocusParcels;
                  setNdviFocusParcels(next);
                  if (next) {
                    // Odak maskesi açıldığında kamera parsellerden uzaktaysa parsellere odaklan
                    const map = mapRef.current;
                    const zoom = map?.getZoom?.() ?? 0;
                    const bounds = map?.getBounds?.();
                    const anyOwnInView =
                      bounds &&
                      fields.some(
                        (f) =>
                          f.ownershipType !== 'neighbor' &&
                          f.center[0] >= bounds.getWest() &&
                          f.center[0] <= bounds.getEast() &&
                          f.center[1] >= bounds.getSouth() &&
                          f.center[1] <= bounds.getNorth(),
                      );
                    if (selectedField) {
                      focusOnField(selectedField, { bottomSheetOpen: false });
                    } else if (!anyOwnInView || zoom < 11) {
                      focusOnAllOwnParcels();
                    }
                  }
                }}
                onToggleCompare={() => {
                  setNdviPlaying(false);
                  setNdviCompareEnabled((prev) => {
                    const next = !prev;
                    if (next && !ndviCompareSceneId && ndviScenes.length >= 2) {
                      const alt =
                        ndviScenes.find((s) => s.id !== selectedNdviSceneId) ??
                        ndviScenes[1];
                      setNdviCompareSceneId(alt?.id ?? null);
                    }
                    if (!next) {
                      setNdviCompareActiveSlot('after');
                    }
                    return next;
                  });
                }}
                onSelectCompareScene={(id) => setNdviCompareSceneId(id)}
                onSelectCompareSlot={(slot) => {
                  setNdviPlaying(false);
                  setNdviCompareActiveSlot(slot);
                }}
                onRefresh={() => {
                  setNdviPlaying(false);
                  void loadNdviScenes(true);
                }}
                onClose={() => {
                  setNdviPlaying(false);
                  setNdviEnabled(false);
                }}
              />
            </div>
          )}

      {/* Sağ Orta / Alt: Yakınlaştır, Uzaklaştır, Pusula, Türkiye Görünümü & Canlı GPS (Mavi Nokta) */}
      <div
        className={[
          'pointer-events-none absolute right-3 z-20 flex flex-col items-end gap-2.5 transition-all duration-200 sm:bottom-10',
          ndviEnabled && !selectedField ? 'bottom-[86px]' : 'bottom-12',
        ].join(' ')}
      >
        <div className="pointer-events-auto flex flex-col overflow-hidden rounded-xl border border-stone-200/90 bg-white/95 shadow-md backdrop-blur">
          <button
            type="button"
            onClick={handleZoomIn}
            aria-label="Haritayı yakınlaştır"
            title="Yakınlaştır (+)"
            className="flex h-10 w-10 items-center justify-center border-b border-stone-200 text-stone-700 transition hover:bg-stone-100 active:bg-stone-200"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            aria-label="Haritayı uzaklaştır"
            title="Uzaklaştır (-)"
            className="flex h-10 w-10 items-center justify-center border-b border-stone-200 text-stone-700 transition hover:bg-stone-100 active:bg-stone-200"
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleResetNorth}
            aria-label="Haritayı kuzeye sıfırla"
            title="Kuzeye Sıfırla (Pusula)"
            className="flex h-10 w-10 items-center justify-center border-b border-stone-200 text-stone-700 transition hover:bg-stone-100 active:bg-stone-200"
          >
            <Compass
              ref={compassIconRef}
              className="h-4 w-4 transition-transform duration-150"
              style={{ transform: `rotate(${-lastViewRef.current.bearing}deg)` }}
            />
          </button>
          <button
            type="button"
            onClick={handleResetTurkeyView}
            aria-label="Türkiye genel görünümüne dön"
            title="Türkiye Genel Görünümü"
            className="flex h-10 w-10 items-center justify-center text-stone-700 transition hover:bg-stone-100 active:bg-stone-200"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
        </div>

        <LiveLocationButton
          status={status}
          followUser={followUser}
          position={position}
          onLocateClick={handleLocateClick}
        />
      </div>

      {/* Seçili Tarla Detay Paneli (Normal görünüm modunda) */}
      {interactionMode === 'view' && selectedField && onUpdateField && onDeleteField && (
        <FieldDetailSheet
          field={selectedField}
          seasons={selectedFieldSeasons}
          activities={selectedFieldActivities}
          onClose={() => onSelectField?.(null)}
          onUpdateField={onUpdateField}
          onDeleteField={onDeleteField}
          onFocusField={focusOnField}
          onStartSplitField={handleStartSplit}
          mergeCandidate={selectedFieldMergeCandidate}
          onMergeFields={onMergeFields}
          onStartNewSeason={onStartNewSeason}
          onDeleteSeason={onDeleteSeason}
          onAddActivity={onQuickActionForField}
          onOpenPhotos={onOpenPhotosForField}
          onShowNdviOnMap={handleShowFieldNdviOnMap}
          onOpenSatellite={onOpenSatelliteForField}
        />
      )}

      {/* Elle Çizim & Tarla Bölme Araç Çubuğu */}
      <PolygonDrawer
        mode={interactionMode}
        points={drawPoints}
        liveAreaDekar={liveDrawAreaDekar}
        totalPerimeterMeters={drawEdgeStats.totalPerimeterMeters}
        splittingField={splittingField}
        splitError={splitError}
        onUndoPoint={() => {
          const next = drawPointsRef.current.slice(0, -1);
          drawPointsRef.current = next;
          setDrawPoints(next);
        }}
        onCompleteDraw={handleCompleteManualDraw}
        onCancel={handleCancelInteraction}
      />

      {/* Sol Alt (Ölçek çubuğunun üstü): Anlık Koordinat & Zoom Göstergesi */}
      {!selectedField && interactionMode === 'view' && (
        <div
          data-testid="map-coords-readout"
          className="pointer-events-none absolute bottom-10 left-3 z-10 hidden items-center gap-2 rounded-lg border border-white/15 bg-stone-950/75 px-2.5 py-1 text-[11px] font-medium text-stone-100 shadow-sm backdrop-blur sm:flex"
        >
          <span ref={coordsSpanRef}>
            {formatCoordinatesTR(lastViewRef.current.lng, lastViewRef.current.lat)}
          </span>
          <span className="text-stone-400">•</span>
          <span ref={zoomSpanRef}>
            Yakınlaştırma: {lastViewRef.current.zoom.toFixed(1)}x
          </span>
        </div>
      )}
        </>
      )}
    </div>
  );
}
