'use client';
// Product CSV import/migration — shared two-step preview UI (csv-import).
import { CsvImport } from './csv-import';
import { PRODUCT_CSV_TEMPLATE } from '@/lib/product-csv';

export function ProductImport({ slug }: { slug: string }) {
  return <CsvImport slug={slug} kind="products" template={PRODUCT_CSV_TEMPLATE} />;
}
