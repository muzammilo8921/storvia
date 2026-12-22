// Agent 103 — renders schema.org JSON-LD (escaped via lib/seo safeJsonLd).
// Server component: <JsonLd data={productJsonLd(...)} /> or an array of graphs.
import { safeJsonLd } from '@/lib/seo';

export function JsonLd({ data }: { data: unknown }) {
  const graphs = Array.isArray(data) ? data : [data];
  return (
    <>
      {graphs.filter(Boolean).map((g, i) => (
        <script
          key={i}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(g) }}
        />
      ))}
    </>
  );
}
export default JsonLd;
