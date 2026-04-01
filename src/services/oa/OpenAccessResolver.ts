/**
 * Open Access resolver.
 * Primary source: Unpaywall API (https://api.unpaywall.org/v2/{doi}?email={email})
 * Free, no auth required beyond a valid email address.
 * Falls back gracefully if unavailable.
 */
import { OAResult } from '../../types';
import { createLogger } from '../../utils/Logger';
import { withTimeout } from '../../utils/timeout';

const logger = createLogger('OAResolver');

// Unpaywall API response shape (partial)
interface UnpaywallResponse {
  doi: string;
  is_oa: boolean;
  best_oa_location?: {
    url_for_pdf: string | null;
    url: string | null;
    host_type: string;
    license: string | null;
  } | null;
  oa_locations?: Array<{
    url_for_pdf: string | null;
    url: string | null;
    host_type: string;
  }>;
}

export class OpenAccessResolver {
  constructor(private email: string) {}

  /**
   * Resolves the best OA version for a given DOI.
   * Returns null for each field if not OA or if resolution fails.
   */
  async resolve(doi: string): Promise<OAResult> {
    if (!doi) {
      return { isOA: false, hasPdf: false, pdfUrl: null, landingPageUrl: null };
    }

    if (!this.email) {
      logger.warn('Unpaywall email not configured — OA resolution skipped');
      return { isOA: false, hasPdf: false, pdfUrl: null, landingPageUrl: null };
    }

    try {
      const cleanDoi = encodeURIComponent(doi.trim());
      const url = `https://api.unpaywall.org/v2/${cleanDoi}?email=${encodeURIComponent(this.email)}`;

      logger.info(`Querying Unpaywall for DOI: ${doi}`);
      const res = await withTimeout(fetch(url), 10000, 'Unpaywall API');

      if (!res.ok) {
        logger.warn(`Unpaywall returned ${res.status} for DOI ${doi}`);
        return { isOA: false, hasPdf: false, pdfUrl: null, landingPageUrl: null };
      }

      const data: UnpaywallResponse = await res.json();

      if (!data.is_oa || !data.best_oa_location) {
        logger.info(`DOI ${doi} is not OA according to Unpaywall`);
        return { isOA: false, hasPdf: false, pdfUrl: null, landingPageUrl: null };
      }

      const best = data.best_oa_location;
      const pdfUrl = best.url_for_pdf ?? this.findPdfFromLocations(data.oa_locations ?? []);
      const landingPageUrl = best.url ?? null;

      logger.info(`OA resolved: pdfUrl=${pdfUrl}, landing=${landingPageUrl}`);
      return {
        isOA: true,
        hasPdf: !!pdfUrl,
        pdfUrl,
        landingPageUrl,
      };
    } catch (err) {
      logger.error('Unpaywall resolution failed', err);
      return { isOA: false, hasPdf: false, pdfUrl: null, landingPageUrl: null };
    }
  }

  private findPdfFromLocations(
    locations: UnpaywallResponse['oa_locations'] = [],
  ): string | null {
    for (const loc of locations) {
      if (loc.url_for_pdf) return loc.url_for_pdf;
    }
    return null;
  }
}
