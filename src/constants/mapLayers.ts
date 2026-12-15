import type { StyleSpecification } from 'maplibre-gl';

export type MapLayerId = 'hybrid' | 'satellite' | 'street';

export interface MapLayerOption {
  id: MapLayerId;
  label: string;
  shortLabel: string;
  description: string;
}

export const MAP_LAYER_OPTIONS: MapLayerOption[] = [
  {
    id: 'hybrid',
    label: 'Uydu + Etiketler (Hibrit)',
    shortLabel: 'Hibrit',
    description: 'Esri uydu görüntüsü üzerinde köy, mahalle ve yol isimleri',
  },
  {
    id: 'satellite',
    label: 'Saf Uydu Görünümü',
    shortLabel: 'Uydu',
    description: 'Etiketsiz yüksek çözünürlüklü uydu arazi görüntüsü',
  },
  {
    id: 'street',
    label: 'Sokak & Arazi Haritası',
    shortLabel: 'Harita',
    description: 'OpenStreetMap yol, yerleşim ve arazi haritası',
  },
];

export const TURKEY_DEFAULT_CENTER: [number, number] = [35.2433, 38.9637];
export const TURKEY_DEFAULT_ZOOM = 5.4;

const ESRI_ATTRIBUTION =
  'Tiles © Esri — Esri, Maxar, Earthstar Geographics, USDA, USGS, GIS User Community';
const OSM_ATTRIBUTION = '© OpenStreetMap katkıda bulunanlar';

const ESRI_IMAGERY_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const ESRI_TRANSPORTATION_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}';
const ESRI_PLACES_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';
const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

export function buildBaseMapStyle(): StyleSpecification {
  return {
    version: 8,
    sources: {
      'esri-imagery': {
        type: 'raster',
        tiles: [ESRI_IMAGERY_URL],
        tileSize: 256,
        maxzoom: 17,
        attribution: ESRI_ATTRIBUTION,
      },
      'esri-transportation': {
        type: 'raster',
        tiles: [ESRI_TRANSPORTATION_URL],
        tileSize: 256,
        maxzoom: 17,
      },
      'esri-places': {
        type: 'raster',
        tiles: [ESRI_PLACES_URL],
        tileSize: 256,
        maxzoom: 17,
      },
      'osm-street': {
        type: 'raster',
        tiles: [OSM_TILE_URL],
        tileSize: 256,
        maxzoom: 19,
        attribution: OSM_ATTRIBUTION,
      },
    },
    layers: [
      {
        id: 'basemap-satellite',
        type: 'raster',
        source: 'esri-imagery',
        layout: { visibility: 'visible' },
      },
      {
        id: 'basemap-street',
        type: 'raster',
        source: 'osm-street',
        layout: { visibility: 'none' },
      },
      {
        id: 'basemap-roads-overlay',
        type: 'raster',
        source: 'esri-transportation',
        layout: { visibility: 'visible' },
        paint: { 'raster-opacity': 0.85 },
      },
      {
        id: 'basemap-places-overlay',
        type: 'raster',
        source: 'esri-places',
        layout: { visibility: 'visible' },
      },
    ],
  };
}

export function getLayerVisibilityMap(layerId: MapLayerId): Record<string, 'visible' | 'none'> {
  if (layerId === 'hybrid') {
    return {
      'basemap-satellite': 'visible',
      'basemap-street': 'none',
      'basemap-roads-overlay': 'visible',
      'basemap-places-overlay': 'visible',
    };
  }
  if (layerId === 'satellite') {
    return {
      'basemap-satellite': 'visible',
      'basemap-street': 'none',
      'basemap-roads-overlay': 'none',
      'basemap-places-overlay': 'none',
    };
  }
  return {
    'basemap-satellite': 'none',
    'basemap-street': 'visible',
    'basemap-roads-overlay': 'none',
    'basemap-places-overlay': 'none',
  };
}
