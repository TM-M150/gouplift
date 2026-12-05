import {
  serializeJsonLd,
  type JsonLd as JsonLdData,
} from "@/lib/structured-data";

/**
 * A page's structured data, for search engines. A plain <script>, not
 * next/script: this is data, not code to run. See lib/structured-data.ts for
 * what may go in it.
 */
export function JsonLd({ data }: { data: JsonLdData }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}
