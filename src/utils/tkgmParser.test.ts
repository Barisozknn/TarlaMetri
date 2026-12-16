import { describe, it, expect } from 'vitest';
import {
  isZipBuffer,
  parseGeoJsonObject,
  parseParcelFileText,
  parseParcelZipBuffer,
  parseTurkishNumber,
} from './tkgmParser';

const sampleTkgmGeoJson = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: {
        ilAdi: 'Konya',
        ilceAdi: 'Çumra',
        mahalleAdi: 'İçeriçumra',
        adaNo: '142',
        parselNo: '18',
        mevkii: 'Dere Boyu',
        nitelik: 'Tarla',
        tapuAlan: '42.540,25',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [32.7745, 37.5712],
            [32.7771, 37.5712],
            [32.7771, 37.5729],
            [32.7745, 37.5729],
            [32.7745, 37.5712],
          ],
        ],
      },
    },
  ],
};

const sampleMultiPolygonGeoJson = {
  type: 'Feature',
  properties: {
    il: 'Ankara',
    ilce: 'Polatlı',
    mahalle: 'Eskipolatlı',
    ada: '205',
    parsel: '4',
    alan: '18500.5',
  },
  geometry: {
    type: 'MultiPolygon',
    coordinates: [
      [
        [
          [32.14, 39.58],
          [32.142, 39.58],
          [32.142, 39.581],
          [32.14, 39.581],
          [32.14, 39.58],
        ],
      ],
      [
        [
          [32.143, 39.58],
          [32.144, 39.58],
          [32.144, 39.581],
          [32.143, 39.581],
          [32.143, 39.58],
        ],
      ],
    ],
  },
};

const sampleKml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <Placemark>
      <name>KML Test Tarlası</name>
      <ExtendedData>
        <Data name="il"><value>Eskişehir</value></Data>
        <Data name="ada"><value>88</value></Data>
        <Data name="parsel"><value>7</value></Data>
      </ExtendedData>
      <Polygon>
        <outerBoundaryIs>
          <LinearRing>
            <coordinates>
              30.5200,39.7700,0 30.5220,39.7700,0 30.5220,39.7715,0 30.5200,39.7715,0 30.5200,39.7700,0
            </coordinates>
          </LinearRing>
        </outerBoundaryIs>
      </Polygon>
    </Placemark>
  </Document>
</kml>`;

describe('tkgmParser — TKGM GeoJSON & KML Ayrıştırma Testleri', () => {
  it('Türkçe ve uluslararası alan sayılarını m² olarak doğru çevirir', () => {
    expect(parseTurkishNumber('42.540,25')).toBe(42540.25);
    expect(parseTurkishNumber('18.400 m2')).toBe(18400);
    expect(parseTurkishNumber('12500.5')).toBe(12500.5);
    expect(parseTurkishNumber('12,5')).toBe(12.5);
    expect(parseTurkishNumber('-')).toBeUndefined();
  });

  it('TKGM FeatureCollection Polygon dosyasını ve özniteliklerini eksiksiz okur', () => {
    const result = parseGeoJsonObject(sampleTkgmGeoJson);
    expect(result.parcels).toHaveLength(1);
    const parcel = result.parcels[0];

    expect(parcel.tkgmInfo.il).toBe('Konya');
    expect(parcel.tkgmInfo.ilce).toBe('Çumra');
    expect(parcel.tkgmInfo.mahalle).toBe('İçeriçumra');
    expect(parcel.tkgmInfo.ada).toBe('142');
    expect(parcel.tkgmInfo.parsel).toBe('18');
    expect(parcel.tkgmInfo.mevkii).toBe('Dere Boyu');
    expect(parcel.tkgmInfo.nitelik).toBe('Tarla');
    expect(parcel.tkgmInfo.tapuAlanM2).toBe(42540.25);
    expect(parcel.suggestedName).toBe('Dere Boyu (142/18)');
    expect(parcel.calculatedAreaDekar).toBeGreaterThan(40);
    expect(parcel.calculatedAreaDekar).toBeLessThan(46);
  });

  it('MultiPolygon Feature dosyasını hatasız ayrıştırır', () => {
    const result = parseGeoJsonObject(sampleMultiPolygonGeoJson);
    expect(result.parcels).toHaveLength(1);
    const parcel = result.parcels[0];
    expect(parcel.geometry.type).toBe('MultiPolygon');
    expect(parcel.tkgmInfo.il).toBe('Ankara');
    expect(parcel.tkgmInfo.ada).toBe('205');
    expect(parcel.tkgmInfo.parsel).toBe('4');
    expect(parcel.tkgmInfo.tapuAlanM2).toBe(18500.5);
    expect(parcel.calculatedAreaDekar).toBeGreaterThan(20);
  });

  it('KML dosyasını GeoJSON formatına çevirerek ayrıştırır', () => {
    const result = parseParcelFileText(sampleKml, 'tarlam.kml');
    expect(result.parcels).toHaveLength(1);
    const parcel = result.parcels[0];
    expect(parcel.suggestedName).toBe('KML Test Tarlası');
    expect(parcel.tkgmInfo.il).toBe('Eskişehir');
    expect(parcel.tkgmInfo.ada).toBe('88');
    expect(parcel.tkgmInfo.parsel).toBe('7');
    expect(parcel.calculatedAreaDekar).toBeGreaterThan(25);
  });

  it('boş veya bozuk JSON/GeoJSON dosyasında anlaşılır Türkçe hata verir', () => {
    expect(() => parseParcelFileText('', 'bos.geojson')).toThrow(/dosyası boş/i);
    expect(() => parseParcelFileText('{bozuk json', 'hatali.geojson')).toThrow(
      /geçerli bir JSON\/GeoJSON dosyası değil/i,
    );
    expect(() =>
      parseParcelFileText(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'Point', coordinates: [32.5, 37.8] },
            },
          ],
        }),
        'nokta.geojson',
      ),
    ).toThrow(/geçerli bir tarla sınırı/i);
  });

  it('ZIP imzasını algılar; boş veya geçersiz SHAPE (.zip) dosyasında web sitesine yönlendiren Türkçe hata verir', async () => {
    const zipHeader = new Uint8Array([0x50, 0x4b, 0x03, 0x04]).buffer;
    const textHeader = new TextEncoder().encode('{"type":"Feature"}').buffer;
    expect(isZipBuffer(zipHeader)).toBe(true);
    expect(isZipBuffer(textHeader)).toBe(false);

    await expect(
      parseParcelZipBuffer(new ArrayBuffer(0), 'shape.zip'),
    ).rejects.toThrow(/parselsorgu\.tkgm\.gov\.tr/i);

    await expect(
      parseParcelZipBuffer(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00]).buffer, 'bozuk.zip'),
    ).rejects.toThrow(/SHAPE \(\.zip\) dosyası okunamadı/i);
  });
});
