'use client';
// Order CSV import/migration — shared two-step preview UI (csv-import).
import { CsvImport } from './csv-import';
import { ORDER_CSV_TEMPLATE } from '@/lib/order-csv';

export function OrderImport({ slug }: { slug: string }) {
  return <CsvImport slug={slug} kind="orders" template={ORDER_CSV_TEMPLATE} />;
}
