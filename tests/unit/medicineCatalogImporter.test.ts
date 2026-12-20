import { describe, expect, it } from 'vitest';
import {
  deduplicateCatalogRows,
  mapIndianMedicineRow,
  parseCsvDataset,
  parseCsvLine,
} from '../../scripts/importMedicineCatalog.mjs';

describe('Task 3: Indian medicine catalog importer validation and deduplication', () => {
  it('parses quoted CSV fields and maps Indian medicine dataset columns cleanly', () => {
    const fields = parseCsvLine(
      '101,"Augmentin 625 Duo Tablet",223.42,False,"Glaxo SmithKline Pharmaceuticals Ltd",allopathy,"strip of 10 tablets","Amoxycillin (500mg)","Clavulanic Acid (125mg)"'
    );
    expect(fields).toHaveLength(9);
    expect(fields[1]).toBe('Augmentin 625 Duo Tablet');

    const row = mapIndianMedicineRow({
      id: '101',
      name: 'Augmentin 625 Duo Tablet',
      'price(₹)': '223.42',
      Is_discontinued: 'False',
      manufacturer_name: 'Glaxo SmithKline Pharmaceuticals Ltd',
      type: 'allopathy',
      pack_size_label: 'strip of 10 tablets',
      short_composition1: 'Amoxycillin (500mg)',
      short_composition2: 'Clavulanic Acid (125mg)',
    });

    expect(row).toEqual({
      medicine_name: 'Augmentin 625 Duo Tablet',
      generic_name: 'Amoxycillin + Clavulanic Acid',
      salt_composition: 'Amoxycillin (500mg) + Clavulanic Acid (125mg)',
      short_composition1: 'Amoxycillin (500mg)',
      short_composition2: 'Clavulanic Acid (125mg)',
      strength: '500mg + 125mg',
      dosage_form: 'Tablet',
      pack_size_label: 'strip of 10 tablets',
      manufacturer_name: 'Glaxo SmithKline Pharmaceuticals Ltd',
      medicine_type: 'allopathy',
      price_inr: 223.42,
      is_discontinued: false,
      is_active: true,
      source_name: 'indian_medicine_dataset_mit',
      external_source_id: '101',
    });
  });

  it('filters discontinued items by default, rejects invalid rows, and deduplicates duplicates', () => {
    const syntheticCsv = [
      'id,name,price(₹),Is_discontinued,manufacturer_name,type,pack_size_label,short_composition1,short_composition2',
      '1,"Dolo 650 Tablet",30.50,FALSE,"Micro Labs Ltd",allopathy,"strip of 15 tablets","Paracetamol (650mg)",',
      '1,"Dolo 650 Tablet",30.50,FALSE,"Micro Labs Ltd",allopathy,"strip of 15 tablets","Paracetamol (650mg)",',
      '2,"Dolo 650 Tablet",30.50,FALSE,"Micro Labs Ltd",allopathy,"strip of 15 tablets","Paracetamol (650mg)",',
      '3,"Old Discontinued Med",10.00,TRUE,"Example Labs",allopathy,"strip of 10 tablets","Salt A (10mg)",',
      '4,,15.00,FALSE,"Example Labs",allopathy,"strip of 10 tablets","Salt B (10mg)",',
    ].join('\n');

    const rows = parseCsvDataset(syntheticCsv);
    expect(rows).toHaveLength(1);
    expect(rows[0].medicine_name).toBe('Dolo 650 Tablet');
    expect(rows[0].external_source_id).toBe('1');

    const deduped = deduplicateCatalogRows([rows[0], { ...rows[0], external_source_id: '99' }]);
    expect(deduped).toHaveLength(1);
  });
});
