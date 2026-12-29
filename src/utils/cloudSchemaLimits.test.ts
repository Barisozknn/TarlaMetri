import { describe, it, expect } from 'vitest';
import {
  CLOUD_SCHEMA_LIMITS,
  isValidIsoDateString,
  normalizeDateOnlyString,
  sanitizeActivityRecord,
  sanitizeFieldRecord,
  sanitizeMachineRecord,
  sanitizeSoilAnalysisRecord,
  simplifyGeometryToMaxBytes,
} from './cloudSchemaLimits';
import { calculateAreaDekar } from './geoCalculations';
import { parseGeoJsonObject } from './tkgmParser';
import type { Field, FieldActivity, Machine, SoilAnalysis } from '../types';
import type { PolygonGeometry } from '../types/geojson';

describe('cloudSchemaLimits — Firestore Rules Sınır Koruması ve Poligon Sadeleştirme (P0-6)', () => {
  it('25.000 köşeli devasa poligonu 380 KB sınırının altına sadeleştirir ve alanı korur', () => {
    const ring: [number, number][] = [];
    for (let i = 0; i < 25_000; i++) {
      const ang = (i / 25_000) * Math.PI * 2;
      ring.push([26.5 + Math.cos(ang) * 0.01, 41.2 + Math.sin(ang) * 0.01]);
    }
    ring.push(ring[0]);
    const densePolygon: PolygonGeometry = { type: 'Polygon', coordinates: [ring] };
    const areaBefore = calculateAreaDekar(densePolygon);
    expect(JSON.stringify(densePolygon).length).toBeGreaterThan(900_000);

    const { geometry, simplified, byteLength } = simplifyGeometryToMaxBytes(densePolygon);
    expect(simplified).toBe(true);
    expect(byteLength).toBeLessThanOrEqual(CLOUD_SCHEMA_LIMITS.GEOMETRY_JSON_MAX_BYTES);

    const areaAfter = calculateAreaDekar(geometry);
    expect(Math.abs(areaAfter - areaBefore) / areaBefore).toBeLessThan(0.01);

    // tkgmParser de aynı poligonu güvenli boyutta kabul edip uyarı vermeli
    const parsed = parseGeoJsonObject(densePolygon);
    expect(parsed.parcels).toHaveLength(1);
    expect(JSON.stringify(parsed.parcels[0].geometry).length).toBeLessThanOrEqual(
      CLOUD_SCHEMA_LIMITS.GEOMETRY_JSON_MAX_BYTES,
    );
    expect(parsed.warnings.some((w) => w.includes('sadeleştirildi'))).toBe(true);
  });

  it('5-6 haneli yıl içeren hatalı tarihleri reddeder ve geçerli YYYY-MM-DD üretir', () => {
    expect(isValidIsoDateString('2026-05-15')).toBe(true);
    expect(isValidIsoDateString('20266-05-15')).toBe(false);
    expect(isValidIsoDateString('2026-02-30')).toBe(false);
    expect(normalizeDateOnlyString('20266-05-15', '2026-05-01')).toBe('2026-05-01');
  });

  it('toprak analizi, tarla ve işlem kayıtlarındaki aşırı metin/sayıları firestore.rules sınırlarına sabitler', () => {
    const dirtySoil: SoilAnalysis = {
      id: 'soil-dirty',
      fieldId: 'f-1',
      analysisDate: '20266-01-01',
      labName: 'L'.repeat(300),
      ph: 22,
      organicMatterPercent: 145,
      limePercent: 180,
      nitrogenPercent: -4,
      salinityEc: 5000,
      microElements: {
        'Zn (Çinko)': -3,
        'Fe (Demir)': 50,
        BilinmeyenElement: 99,
      },
      recommendations: 'R'.repeat(12_000),
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const cleanSoil = sanitizeSoilAnalysisRecord(dirtySoil);
    expect(cleanSoil.ph).toBe(14);
    expect(cleanSoil.organicMatterPercent).toBe(100);
    expect(cleanSoil.limePercent).toBe(100);
    expect(cleanSoil.nitrogenPercent).toBe(0);
    expect(cleanSoil.salinityEc).toBe(1000);
    expect(cleanSoil.labName?.length).toBe(CLOUD_SCHEMA_LIMITS.LAB_NAME_MAX);
    expect(cleanSoil.recommendations?.length).toBe(CLOUD_SCHEMA_LIMITS.RECOMMENDATIONS_MAX);
    expect(cleanSoil.microElements).toEqual({ 'Zn (Çinko)': 0, 'Fe (Demir)': 50 });
    expect(isValidIsoDateString(cleanSoil.analysisDate)).toBe(true);

    const dirtyField: Field = {
      id: 'f-dirty',
      customName: 'T'.repeat(400),
      ownershipType: 'own',
      color: '#eab308',
      calculatedAreaDekar: 25,
      geometry: {
        type: 'Polygon',
        coordinates: [[[26.5, 41.2], [26.51, 41.2], [26.51, 41.21], [26.5, 41.2]]],
      },
      center: [26.505, 41.205],
      notes: 'N'.repeat(6000),
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const cleanField = sanitizeFieldRecord(dirtyField);
    expect(cleanField.customName.length).toBe(CLOUD_SCHEMA_LIMITS.FIELD_NAME_MAX);
    expect(cleanField.notes?.length).toBe(CLOUD_SCHEMA_LIMITS.NOTES_MAX);

    const dirtyAct: FieldActivity = {
      id: 'a-dirty',
      fieldId: 'f-dirty',
      activityType: 'observation',
      date: '2026-05-01',
      photos: [
        {
          id: 'p1',
          dataUrl: '',
          caption: 'A'.repeat(500),
          takenAt: '2026-05-01T10:00:00Z',
        },
      ],
      createdAt: '2026-05-01T00:00:00Z',
      updatedAt: '2026-05-01T00:00:00Z',
    };
    const cleanAct = sanitizeActivityRecord(dirtyAct);
    expect(cleanAct.photos?.[0].caption?.length).toBe(
      CLOUD_SCHEMA_LIMITS.PHOTO_CAPTION_MAX,
    );
  });

  it('Faz 2 (O-2 / O-3 / O-5): bilinmeyen ekstra alanları temizler, hex dışı rengi sıfırlar ve http:// ile SVG dataUrl yi reddeder', () => {
    const fieldWithExtra = {
      id: 'f-extra',
      customName: 'Güvenli Tarla',
      ownershipType: 'own' as const,
      color: 'red; background:url(javascript:alert(1))',
      calculatedAreaDekar: 12,
      geometry: {
        type: 'Polygon' as const,
        coordinates: [[[26.5, 41.2], [26.51, 41.2], [26.51, 41.21], [26.5, 41.2]]],
      },
      center: [26.505, 41.205] as [number, number],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      rogueInjectedKey: 'should-be-stripped',
    } as unknown as Field;

    const cleanField = sanitizeFieldRecord(fieldWithExtra);
    expect(cleanField.color).toBe('#eab308');
    expect('rogueInjectedKey' in cleanField).toBe(false);

    const actWithUnsafePhotos = {
      id: 'a-unsafe',
      fieldId: 'f-extra',
      activityType: 'observation' as const,
      date: '2026-05-01',
      photos: [
        {
          id: 'p-svg',
          dataUrl: 'data:image/svg+xml;base64,PHN2Zz48c2NyaXB0Pjwvc2NyaXB0Pjwvc3ZnPg==',
          storageUrl: 'http://insecure.example.com/photo.jpg',
          takenAt: '2026-05-01T10:00:00Z',
        },
        {
          id: 'p-ok',
          dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
          storageUrl: 'https://tarlametri-photos.obaris2222.workers.dev/photos/users/u1/a1/p1.jpg',
          takenAt: '2026-05-01T10:00:00Z',
        },
      ],
      createdAt: '2026-05-01T00:00:00Z',
      updatedAt: '2026-05-01T00:00:00Z',
      unknownExtraProp: 123,
    } as unknown as FieldActivity;

    const cleanAct = sanitizeActivityRecord(actWithUnsafePhotos);
    expect('unknownExtraProp' in cleanAct).toBe(false);
    expect(cleanAct.photos?.[0].dataUrl).toBe('');
    expect(cleanAct.photos?.[0].storageUrl).toBeUndefined();
    expect(cleanAct.photos?.[1].dataUrl).toBe('data:image/jpeg;base64,/9j/4AAQSkZJRg==');
    expect(cleanAct.photos?.[1].storageUrl).toBe(
      'https://tarlametri-photos.obaris2222.workers.dev/photos/users/u1/a1/p1.jpg',
    );
  });

  it('makine kayıtlarında yalnızca traktör için geçerli hex rengi ve traktör/biçerdöver harici ekipmanlar için yıl birimini korur', () => {
    const baseMachine: Machine = {
      id: 'm-1',
      name: 'Traktör',
      machineType: 'tractor',
      color: '#1d4ed8',
      meterUnit: 'years',
      currentMeter: 100,
      maintenanceInterval: 250,
      lastMaintenanceMeter: 0,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const cleanTractor = sanitizeMachineRecord(baseMachine);
    expect(cleanTractor.color).toBe('#1d4ed8');
    // Traktörde yıl birimi saate döndürülmeli
    expect(cleanTractor.meterUnit).toBe('hours');

    const badColorTractor = sanitizeMachineRecord({
      ...baseMachine,
      color: 'javascript:alert(1)',
    });
    expect(badColorTractor.color).toBeUndefined();

    const cleanHarvester = sanitizeMachineRecord({
      ...baseMachine,
      machineType: 'harvester',
      color: '#dc2626',
      meterUnit: 'years',
    });
    expect(cleanHarvester.color).toBeUndefined();
    expect(cleanHarvester.meterUnit).toBe('hours');

    const cleanSprayer = sanitizeMachineRecord({
      ...baseMachine,
      name: 'Holder 1000L',
      machineType: 'sprayer',
      color: '#15803d',
      meterUnit: 'years',
      maintenanceInterval: 1,
    });
    expect(cleanSprayer.color).toBeUndefined();
    expect(cleanSprayer.meterUnit).toBe('years');
    expect(cleanSprayer.maintenanceInterval).toBe(1);
  });
});
