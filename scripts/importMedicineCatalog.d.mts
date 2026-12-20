export interface MappedCatalogRow {
  medicine_name: string;
  generic_name: string | null;
  salt_composition: string | null;
  short_composition1: string | null;
  short_composition2: string | null;
  strength: string | null;
  dosage_form: string | null;
  pack_size_label: string | null;
  manufacturer_name: string | null;
  medicine_type: 'allopathy' | 'ayurveda' | 'homeopathy' | 'unani' | 'siddha' | 'supplement' | 'other';
  price_inr: number | null;
  is_discontinued: boolean;
  is_active: boolean;
  source_name: string;
  external_source_id: string;
}

export declare const DEFAULT_SOURCE_NAME: string;
export declare function parseCsvLine(line: string): string[];
export declare function mapIndianMedicineRow(
  raw: Record<string, string | number | boolean | null | undefined>,
  sourceName?: string
): MappedCatalogRow | null;
export declare function deduplicateCatalogRows(rows: MappedCatalogRow[]): MappedCatalogRow[];
export declare function parseCsvDataset(
  csvContent: string,
  options?: { limit?: number; includeDiscontinued?: boolean; sourceName?: string }
): MappedCatalogRow[];
