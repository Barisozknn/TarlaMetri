import { describe, it, expect } from 'vitest';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import {
  triangulatePolygonWithHoles,
  type Point2D,
} from './maskTriangulator';

function ringArea(closed: Point2D[]): number {
  let sum = 0;
  for (let i = 0; i < closed.length - 1; i += 1) {
    sum += closed[i][0] * closed[i + 1][1] - closed[i + 1][0] * closed[i][1];
  }
  return Math.abs(sum / 2);
}

describe('maskTriangulator — Deliksiz Dış Maske Üçgenleyici', () => {
  it('tek eğik/girintili parsel deliğini (Tosba Çayırı benzeri) sıfır delikli dışbükey üçgenlere doğru alanla böler', () => {
    const outer: Point2D[] = [
      [26.0, 41.0],
      [27.0, 41.0],
      [27.0, 42.0],
      [26.0, 42.0],
      [26.0, 41.0],
    ];
    // Eğik çokgen parsel (Tosba Çayırı benzeri 5 köşeli şekil)
    const parcelHole: Point2D[] = [
      [26.551, 41.671],
      [26.555, 41.6695],
      [26.559, 41.676],
      [26.556, 41.6752],
      [26.5535, 41.674],
      [26.551, 41.671],
    ];

    const tris = triangulatePolygonWithHoles(outer, [parcelHole]);
    expect(tris).not.toBeNull();
    expect(tris!.length).toBeGreaterThanOrEqual(7);

    const totalTriArea = tris!.reduce((s, t) => s + ringArea(t), 0);
    const expected = ringArea(outer) - ringArea(parcelHole);
    expect(Math.abs(totalTriArea - expected) / expected).toBeLessThan(1e-6);

    // Hiçbir maske üçgeninin ağırlık merkezi parselin içine düşmemeli!
    const parcelPoly = {
      type: 'Polygon' as const,
      coordinates: [parcelHole],
    };
    for (const tri of tris!) {
      expect(tri).toHaveLength(4);
      const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3;
      const cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
      const insideParcel = booleanPointInPolygon(
        { type: 'Point', coordinates: [cx, cy] },
        parcelPoly,
      );
      expect(insideParcel).toBe(false);
    }
  });

  it('çok sayıda (5 adet) farklı konumdaki parseli tek seferde hatasız üçgenler', () => {
    const outer: Point2D[] = [
      [26.0, 41.0],
      [27.0, 41.0],
      [27.0, 42.0],
      [26.0, 42.0],
      [26.0, 41.0],
    ];
    const holes: Point2D[][] = [
      [
        [26.2, 41.2],
        [26.25, 41.2],
        [26.25, 41.25],
        [26.2, 41.25],
        [26.2, 41.2],
      ],
      [
        [26.4, 41.22],
        [26.48, 41.2],
        [26.46, 41.3],
        [26.4, 41.28],
        [26.4, 41.22],
      ],
      // L-şekli girintili (concave) parsel
      [
        [26.6, 41.5],
        [26.7, 41.5],
        [26.7, 41.54],
        [26.64, 41.54],
        [26.64, 41.6],
        [26.6, 41.6],
        [26.6, 41.5],
      ],
      [
        [26.3, 41.7],
        [26.36, 41.7],
        [26.36, 41.76],
        [26.3, 41.76],
        [26.3, 41.7],
      ],
      [
        [26.75, 41.72],
        [26.82, 41.72],
        [26.82, 41.79],
        [26.75, 41.79],
        [26.75, 41.72],
      ],
    ];

    const tris = triangulatePolygonWithHoles(outer, holes);
    expect(tris).not.toBeNull();
    const totalTriArea = tris!.reduce((s, t) => s + ringArea(t), 0);
    const expected =
      ringArea(outer) - holes.reduce((s, h) => s + ringArea(h), 0);
    expect(Math.abs(totalTriArea - expected) / expected).toBeLessThan(1e-6);

    for (const tri of tris!) {
      const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3;
      const cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
      for (const h of holes) {
        const inside = booleanPointInPolygon(
          { type: 'Point', coordinates: [cx, cy] },
          { type: 'Polygon', coordinates: [h] },
        );
        expect(inside).toBe(false);
      }
    }
  });
});
