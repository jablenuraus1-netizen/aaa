export const GOOGLE_MAPS_API_KEY: string =
  import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '';

export const MAPS_ATTRIBUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

export const DEFAULT_HOSPITAL_COORDS: google.maps.LatLngLiteral = {
  lat: 23.8103,
  lng: 90.4311,
};

export interface CampusHub {
  id: string;
  name: string;
  address: string;
  category: 'CAMPUS' | 'CLINIC' | 'DEPOT' | 'SHUTTLE_STOP';
  position: google.maps.LatLngLiteral;
}

export const HOSPITAL_CAMPUS_HUBS: CampusHub[] = [
  {
    id: 'hub-main-campus',
    name: 'Evercare Main Campus',
    address: 'Plot 81, Block E, Bashundhara R/A, Dhaka 1229',
    category: 'CAMPUS',
    position: { lat: 23.8103, lng: 90.4311 },
  },
  {
    id: 'hub-diagnostic-annex',
    name: 'Diagnostic & Lab Annex',
    address: 'Road 11, Banani, Dhaka 1213',
    category: 'CLINIC',
    position: { lat: 23.7937, lng: 90.4066 },
  },
  {
    id: 'hub-central-depot',
    name: 'Central Pharmacy & Supply Depot',
    address: 'Tejgaon Industrial Area, Dhaka 1208',
    category: 'DEPOT',
    position: { lat: 23.7639, lng: 90.3995 },
  },
  {
    id: 'hub-uttara-shuttle',
    name: 'Uttara Staff Shuttle Hub',
    address: 'Sector 7, Uttara, Dhaka 1230',
    category: 'SHUTTLE_STOP',
    position: { lat: 23.8686, lng: 90.3987 },
  },
];

export function isMapsQuotaError(err: unknown): boolean {
  if (!err) return false;
  const anyErr = err as { status?: unknown; code?: unknown; message?: unknown };
  const statusStr = String(anyErr?.status ?? '').toUpperCase();
  const codeNum = Number(anyErr?.code ?? 0);
  const msg =
    err instanceof Error
      ? err.message
      : typeof anyErr?.message === 'string'
        ? anyErr.message
        : String(err);

  return (
    codeNum === 429 ||
    statusStr === 'RESOURCE_EXHAUSTED' ||
    statusStr === 'OVER_QUERY_LIMIT' ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('OverQuotaMapError') ||
    msg.includes('QuotaExceededError') ||
    msg.includes('429')
  );
}

export function reportMapsQuotaIfNeeded(err: unknown): boolean {
  if (isMapsQuotaError(err)) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    return true;
  }
  return false;
}
