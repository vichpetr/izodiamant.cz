import { cutArea, computeTotals, recommendedTechnology, suggestedPricePerM2 } from './calc';
import { isTechnology, type QuoteItem, type QuoteMode, type TechnologyId } from './model';
import { detectRegion, isRegion, regionDistance, transportCalcFor, type Pricing } from './pricing';

export function quoteNumberInput(value: unknown, min: number, max: number): number | null {
  const n = typeof value === 'string' && value.trim() ? Number(value.replace(',', '.')) : value;
  return typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 100) / 100 : null;
}

export function quoteDimensions(input: { lengthM?: unknown; thicknessCm?: unknown; material?: unknown }) {
  return {
    lengthM: quoteNumberInput(input.lengthM, 0.1, 2000),
    thicknessCm: quoteNumberInput(input.thicknessCm, 5, 250),
    material: typeof input.material === 'string' && ['cihla', 'kamen', 'beton', 'jine'].includes(input.material) ? input.material : null,
  };
}

export function quoteTechnologies(value: unknown, material: string | null, thicknessCm: number | null): TechnologyId[] {
  const technologies = Array.isArray(value) ? value.filter(isTechnology) : [];
  return technologies.length ? [...new Set(technologies)] : [recommendedTechnology(material, thicknessCm)];
}

export function quoteItems(
  dimensions: { lengthM: number | null; thicknessCm: number | null },
  technologies: TechnologyId[],
  pricing: Pricing,
  region: string | null,
  existing: QuoteItem[] = [],
  changed = { length: true, thickness: true },
): QuoteItem[] {
  return technologies.flatMap((technology) => {
    const previous = existing.filter((item) => item.technology === technology);
    return (previous.length ? previous : [null]).flatMap((item) => {
      const length = changed.length ? dimensions.lengthM : item?.length_m ?? dimensions.lengthM;
      const thickness = changed.thickness ? dimensions.thicknessCm : item?.thickness_cm ?? dimensions.thicknessCm;
      const area = cutArea(length, thickness);
      if (area === null && existing.length && (!item || changed.length || changed.thickness)) {
        throw new Error('Pro úpravu položek chybí délka nebo tloušťka zdiva.');
      }
      if (area === null && !item) return [];
      return [{
        technology, length_m: length, thickness_cm: thickness,
        area_m2: area ?? item!.area_m2,
        price_per_m2: item?.price_per_m2 ?? suggestedPricePerM2(technology, pricing, region),
      }];
    });
  }).map((item, position) => ({ ...item, position }));
}

export function quoteLocation(pricing: Pricing, siteAddress: string | null, city: string | null, fallbackRegion?: unknown) {
  const addressRegion = detectRegion(siteAddress, city);
  const region = addressRegion ?? (city && isRegion(fallbackRegion) ? fallbackRegion : null);
  return {
    region,
    distance_km: region ? regionDistance(pricing, region) : null,
    transport_calc: JSON.stringify(transportCalcFor(pricing, region)),
  };
}

export function quoteTransport(quote: { mode: QuoteMode; transport_price: number; distance_km: number | null; transport_calc: string | null }, items: QuoteItem[]): number {
  return computeTotals(quote, items).transport;
}
