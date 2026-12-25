import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  Cloud,
  Fuel,
  MapPin,
  Navigation,
  Plus,
  Route,
  Search,
  Trash2,
  Truck,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { Badge, Button, Card, Input, Select, TableSkeleton } from '../../components/ui/Primitives';
import { KpiCard, buildSeriesFromDates } from '../../components/ui/KpiCard';
import { QuickModal } from '../../components/ui/QuickModal';
import { fmtCurrency, fmtDateOnly, fmtDateTime, fmtEnum, sortByNameAsc } from '../../lib/utils';
import { HospitalCampusMap, type MapMarkerItem } from '../../components/maps/HospitalCampusMap';
import { PlaceAutocompleteInput, type SelectedPlaceResult } from '../../components/maps/PlaceAutocompleteInput';
import type { ComputedRouteSummary } from '../../components/maps/RouteDisplay';
import { DEFAULT_HOSPITAL_COORDS, HOSPITAL_CAMPUS_HUBS } from '../../lib/googleMaps';
import { useFirebase } from '../../components/firebase/FirebaseProvider';
import {
  createSavedLocation,
  deleteSavedLocation,
  listSavedLocations,
  type LocationCategory,
  type SavedLocationRecord,
} from '../../lib/firebase';

const VEH_TONE: Record<string, 'emerald' | 'blue' | 'amber'> = {
  AVAILABLE: 'emerald',
  IN_USE: 'blue',
  MAINTENANCE: 'amber',
};

export function TransportPage() {
  const qc = useQueryClient();
  const { firebaseUser, authReady, signingIn, signInWithGoogle } = useFirebase();
  const [tab, setTab] = useState<'fleet' | 'trips' | 'fuel' | 'map'>('fleet');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [vehOpen, setVehOpen] = useState(false);
  const [tripOpen, setTripOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);

  const [vehForm, setVehForm] = useState({ plateNumber: '', type: 'Supply Van', driverName: '', assignedRoute: '', capacity: '' });
  const [tripForm, setTripForm] = useState({ plateNumber: '', purpose: '', origin: 'Main Campus', destination: '', driverName: '', distanceKm: '15' });
  const [logForm, setLogForm] = useState({ plateNumber: '', entryType: 'FUEL', cost: '', liters: '', odometerKm: '', note: '' });

  // Interactive Google Maps Route Planner & Firestore Saved Locations state
  const [originText, setOriginText] = useState(HOSPITAL_CAMPUS_HUBS[0].address);
  const [destText, setDestText] = useState(HOSPITAL_CAMPUS_HUBS[1].address);
  const [routeOrigin, setRouteOrigin] = useState<string | google.maps.LatLngLiteral | null>(HOSPITAL_CAMPUS_HUBS[0].position);
  const [routeDest, setRouteDest] = useState<string | google.maps.LatLngLiteral | null>(HOSPITAL_CAMPUS_HUBS[1].position);
  const [routeSummary, setRouteSummary] = useState<ComputedRouteSummary | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [selectedPlace, setSelectedPlace] = useState<SelectedPlaceResult | null>(null);
  const [waypointName, setWaypointName] = useState('');
  const [waypointCategory, setWaypointCategory] = useState<LocationCategory>('CLINIC');
  const [savedLocations, setSavedLocations] = useState<SavedLocationRecord[]>([]);
  const [loadingLocations, setLoadingLocations] = useState(false);
  const [savingLocation, setSavingLocation] = useState(false);

  useEffect(() => {
    if (!authReady || !firebaseUser) {
      setSavedLocations([]);
      return;
    }
    let active = true;
    setLoadingLocations(true);
    listSavedLocations(firebaseUser.uid)
      .then((rows) => {
        if (active) setSavedLocations(rows);
      })
      .catch(() => {
        if (active) setSavedLocations([]);
      })
      .finally(() => {
        if (active) setLoadingLocations(false);
      });
    return () => {
      active = false;
    };
  }, [authReady, firebaseUser]);

  const mapMarkers = useMemo<MapMarkerItem[]>(() => {
    const hubMarkers: MapMarkerItem[] = HOSPITAL_CAMPUS_HUBS.map((h) => ({
      id: h.id,
      title: h.name,
      subtitle: h.address,
      badge: fmtEnum(h.category),
      position: h.position,
      pinColor: h.category === 'CAMPUS' ? '#0D9488' : '#232A3F',
      pinBorder: '#0F172A',
    }));
    const cloudMarkers: MapMarkerItem[] = savedLocations.map((loc) => ({
      id: `cloud-${loc.id}`,
      title: loc.name,
      subtitle: loc.address,
      badge: `Saved · ${fmtEnum(loc.category)}`,
      position: { lat: loc.lat, lng: loc.lng },
      pinColor: '#D97706',
      pinBorder: '#92400E',
    }));
    return [...hubMarkers, ...cloudMarkers];
  }, [savedLocations]);

  const { data, isLoading } = useQuery<any>({
    queryKey: ['ops', 'transport'],
    queryFn: () => apiFetch('/ops/transport'),
  });

  const vehicles: any[] = data?.vehicles ?? [];
  const sortedVehicles = useMemo(() => sortByNameAsc(vehicles, (v) => v.plateNumber || ''), [vehicles]);
  const trips: any[] = data?.trips ?? [];
  const fuelLogs: any[] = data?.fuelLogs ?? [];
  const summary = data?.summary ?? {};

  const invalidate = () => qc.invalidateQueries({ queryKey: ['ops', 'transport'] });

  const createVehMut = useMutation({
    mutationFn: () => apiFetch('/ops/transport', { method: 'POST', body: JSON.stringify(vehForm) }),
    onSuccess: () => { invalidate(); setVehOpen(false); toast.success('Vehicle added to fleet.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to add vehicle'),
  });

  const updateVehMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/ops/transport/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => { invalidate(); toast.success('Vehicle status updated.'); },
    onError: (e: any) => toast.error(e?.message || 'Update failed'),
  });

  const createTripMut = useMutation({
    mutationFn: () => apiFetch('/ops/transport/trips', { method: 'POST', body: JSON.stringify(tripForm) }),
    onSuccess: () => { invalidate(); setTripOpen(false); toast.success('Trip logged.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to log trip'),
  });

  const updateTripMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/ops/transport/trips/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => { invalidate(); toast.success('Trip updated.'); },
  });

  const createLogMut = useMutation({
    mutationFn: () => apiFetch('/ops/transport/logs', { method: 'POST', body: JSON.stringify(logForm) }),
    onSuccess: () => { invalidate(); setLogOpen(false); toast.success('Fuel / maintenance log saved.'); },
    onError: (e: any) => toast.error(e?.message || 'Failed to save log'),
  });

  const q = search.trim().toLowerCase();
  const filteredVehicles = useMemo(() => vehicles.filter((v) => {
    if (statusFilter !== 'ALL' && v.status !== statusFilter) return false;
    if (!q) return true;
    return [v.plateNumber, v.type, v.driverName, v.assignedRoute, v.unitCode].filter(Boolean).join(' ').toLowerCase().includes(q);
  }), [vehicles, statusFilter, q]);

  const openTrip = () => {
    setTripForm({ plateNumber: vehicles[0]?.plateNumber ?? '', purpose: '', origin: 'Main Campus', destination: '', driverName: vehicles[0]?.driverName ?? '', distanceKm: '15' });
    setTripOpen(true);
  };

  const openLog = () => {
    setLogForm({ plateNumber: vehicles[0]?.plateNumber ?? '', entryType: 'FUEL', cost: '', liters: '', odometerKm: '', note: '' });
    setLogOpen(true);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#232A3F] dark:text-[#EEF0F6]">Transport &amp; Fleet</h1>
          <p className="text-sm text-[#232A3F]/65 dark:text-[#EEF0F6]/65">
            Non-ambulance hospital fleet: supply vans, staff shuttles, mobile clinics, trip logs, and service alerts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => setTab('map')} className="whitespace-nowrap shrink-0">
            <Route className="h-4 w-4" /> Route Map
          </Button>
          <Button variant="secondary" onClick={openLog} className="whitespace-nowrap shrink-0">
            <Fuel className="h-4 w-4" /> Log Fuel / Service
          </Button>
          <Button variant="secondary" onClick={openTrip} className="whitespace-nowrap shrink-0">
            <Navigation className="h-4 w-4" /> Dispatch Trip
          </Button>
          <Button onClick={() => setVehOpen(true)} className="whitespace-nowrap shrink-0">
            <Plus className="h-4 w-4" /> Add Vehicle
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      {(() => {
        const totalUnits = summary.total ?? 0;
        const availableUnits = summary.available ?? 0;
        const availPct = totalUnits > 0 ? Math.round((availableUnits / totalUnits) * 100) : 0;
        const alertCount = summary.serviceAlerts ?? 0;
        const totalSpend = (summary.totalFuelCost ?? 0) + (summary.totalMaintCost ?? 0);
        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
            <KpiCard
              tone="sky"
              title="Total Fleet"
              value={totalUnits}
              icon={Truck}
              subtitle="Non-ambulance units"
              trendIcon="none"
              loading={isLoading}
              onClick={() => { setTab('fleet'); setStatusFilter('ALL'); }}
            />
            <KpiCard
              tone="aqua"
              title="Available"
              value={availableUnits}
              icon={CheckCircle2}
              subtitle={`${summary.inUse ?? 0} currently in use`}
              progress={totalUnits > 0 ? availPct : undefined}
              progressLabel={totalUnits > 0 ? `${availPct}% ready` : undefined}
              trendIcon="up"
              loading={isLoading}
              onClick={() => { setTab('fleet'); setStatusFilter(statusFilter === 'AVAILABLE' ? 'ALL' : 'AVAILABLE'); }}
            />
            <KpiCard
              tone="lime"
              title="Active Trips"
              value={summary.activeTrips ?? 0}
              icon={Navigation}
              subtitle={`${trips.length} total logged`}
              sparkData={buildSeriesFromDates(trips, (t) => t.departureAt)}
              trendIcon="activity"
              loading={isLoading}
              onClick={() => setTab('trips')}
            />
            <KpiCard
              tone="butter"
              title="Service Alerts"
              value={alertCount}
              icon={AlertTriangle}
              subtitle={`${summary.maintenance ?? 0} in workshop`}
              badge={alertCount > 0 ? { tone: 'warning', label: 'Service Due' } : { tone: 'ok', label: 'Fleet OK' }}
              trendIcon="none"
              loading={isLoading}
              onClick={() => { setTab('fleet'); setStatusFilter('MAINTENANCE'); }}
            />
            <KpiCard
              tone="sky"
              title="Fuel & Maint. Spend"
              value={fmtCurrency(totalSpend)}
              icon={Fuel}
              subtitle={`Fuel ${fmtCurrency(summary.totalFuelCost ?? 0)}`}
              trendIcon="activity"
              loading={isLoading}
              onClick={() => setTab('fuel')}
            />
          </div>
        );
      })()}

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-[#F6F3EC] dark:bg-[#141824] border border-[#232A3F]/8 dark:border-[#EEF0F6]/8">
          {([['fleet', `Fleet (${vehicles.length})`], ['trips', `Trip Logs (${trips.length})`], ['fuel', `Fuel & Maint. (${fuelLogs.length})`], ['map', 'Campus & Route Map']] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-full transition whitespace-nowrap shrink-0 ${
                tab === k ? 'bg-[#FFFFFF] dark:bg-[#1D2334] text-[#232A3F] dark:text-[#EEF0F6] shadow-sm' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'fleet' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-48">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search plate, driver..." className="pl-8 py-1.5 text-xs" />
            </div>
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-36 py-1.5 text-xs">
              <option value="ALL">All Statuses</option>
              <option value="AVAILABLE">Available</option>
              <option value="IN_USE">In Use</option>
              <option value="MAINTENANCE">Maintenance</option>
            </Select>
          </div>
        )}
      </div>

      {isLoading ? (
        <Card className="overflow-hidden"><TableSkeleton rows={5} cols={5} /></Card>
      ) : tab === 'fleet' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="bg-[#F6F3EC]/70 dark:bg-[#141824]/70 text-xs text-slate-500 uppercase whitespace-nowrap">
                <tr>
                  <th className="text-left px-3.5 py-3 font-medium">Vehicle</th>
                  <th className="text-left px-3.5 py-3 font-medium">Driver &amp; Route</th>
                  <th className="text-left px-3.5 py-3 font-medium">Fuel</th>
                  <th className="text-left px-3.5 py-3 font-medium">Next Service</th>
                  <th className="text-left px-3.5 py-3 font-medium">Status</th>
                  <th className="text-right px-3.5 py-3 font-medium">Update</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232A3F]/8 dark:divide-[#EEF0F6]/8">
                {filteredVehicles.map((v) => (
                  <tr key={v.id} className="hover:bg-[#F6F3EC]/60 dark:hover:bg-[#252D42]/60">
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <p className="font-semibold text-[#232A3F] dark:text-[#EEF0F6] font-mono text-xs">{v.plateNumber}</p>
                      <p className="text-xs text-slate-500">{v.type} · {v.capacity}</p>
                    </td>
                    <td className="px-3.5 py-3 text-xs">
                      <p className="font-medium text-slate-800 dark:text-slate-200">{v.driverName}</p>
                      <p className="text-slate-500">{v.assignedRoute}</p>
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap text-xs tabular-nums">
                      <div className="flex items-center gap-2">
                        <div className="w-16 h-2 rounded-full bg-[#F6F3EC] dark:bg-[#141824] overflow-hidden">
                          <div className={`h-full rounded-full ${v.fuelLevelPct < 40 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${v.fuelLevelPct}%` }} />
                        </div>
                        <span>{v.fuelLevelPct}%</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">{v.odometerKm.toLocaleString()} km</p>
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap text-xs tabular-nums">
                      <span className={`inline-flex items-center gap-1 font-medium ${v.serviceAlert ? 'text-rose-600' : 'text-slate-700 dark:text-slate-300'}`}>
                        {v.serviceAlert && <AlertTriangle className="h-3.5 w-3.5" />}
                        {fmtDateOnly(v.nextServiceDate)}
                      </span>
                      <p className="text-[11px] text-slate-500 mt-0.5">Due @ {v.nextServiceDueKm.toLocaleString()} km</p>
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <Badge tone={VEH_TONE[v.status] ?? 'neutral'}>{fmtEnum(v.status)}</Badge>
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap text-right">
                      <Select value={v.status} onChange={(e) => updateVehMut.mutate({ id: v.id, status: e.target.value })} className="w-32 py-1 text-xs inline-block">
                        <option value="AVAILABLE">Available</option>
                        <option value="IN_USE">In Use</option>
                        <option value="MAINTENANCE">Maintenance</option>
                      </Select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : tab === 'trips' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="bg-[#F6F3EC]/70 dark:bg-[#141824]/70 text-xs text-slate-500 uppercase whitespace-nowrap">
                <tr>
                  <th className="text-left px-3.5 py-3 font-medium">Vehicle &amp; Driver</th>
                  <th className="text-left px-3.5 py-3 font-medium">Purpose &amp; Route</th>
                  <th className="text-left px-3.5 py-3 font-medium">Departure</th>
                  <th className="text-right px-3.5 py-3 font-medium">Distance</th>
                  <th className="text-left px-3.5 py-3 font-medium">Status</th>
                  <th className="text-right px-3.5 py-3 font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232A3F]/8 dark:divide-[#EEF0F6]/8">
                {trips.map((t) => (
                  <tr key={t.id} className="hover:bg-[#F6F3EC]/60 dark:hover:bg-[#252D42]/60">
                    <td className="px-3.5 py-3 whitespace-nowrap text-xs">
                      <p className="font-mono font-semibold text-[#232A3F] dark:text-[#EEF0F6]">{t.plateNumber}</p>
                      <p className="text-slate-500">{t.driverName} · {t.vehicleType}</p>
                    </td>
                    <td className="px-3.5 py-3 text-xs">
                      <p className="font-medium text-[#232A3F] dark:text-[#EEF0F6]">{t.purpose}</p>
                      <p className="text-slate-500">{t.origin} → {t.destination}</p>
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap text-xs tabular-nums text-slate-600 dark:text-slate-400">{fmtDateTime(t.departureAt)}</td>
                    <td className="px-3.5 py-3 whitespace-nowrap text-right text-xs tabular-nums">{t.distanceKm} km</td>
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <Badge tone={t.status === 'COMPLETED' ? 'emerald' : t.status === 'IN_TRANSIT' ? 'blue' : 'amber'}>{fmtEnum(t.status)}</Badge>
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap text-right">
                      {t.status !== 'COMPLETED' && (
                        <Button variant="secondary" onClick={() => updateTripMut.mutate({ id: t.id, status: 'COMPLETED' })} className="text-xs py-1 px-2.5">
                          Complete
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : tab === 'fuel' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="bg-[#F6F3EC]/70 dark:bg-[#141824]/70 text-xs text-slate-500 uppercase whitespace-nowrap">
                <tr>
                  <th className="text-left px-3.5 py-3 font-medium">Vehicle</th>
                  <th className="text-left px-3.5 py-3 font-medium">Type</th>
                  <th className="text-left px-3.5 py-3 font-medium">Note</th>
                  <th className="text-right px-3.5 py-3 font-medium">Odometer</th>
                  <th className="text-right px-3.5 py-3 font-medium">Cost</th>
                  <th className="text-left px-3.5 py-3 font-medium">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232A3F]/8 dark:divide-[#EEF0F6]/8">
                {fuelLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-[#F6F3EC]/60 dark:hover:bg-[#252D42]/60">
                    <td className="px-3.5 py-3 font-mono text-xs font-semibold whitespace-nowrap">{l.plateNumber}</td>
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <Badge tone={l.entryType === 'FUEL' ? 'blue' : 'amber'}>{fmtEnum(l.entryType)}</Badge>
                    </td>
                    <td className="px-3.5 py-3 text-xs text-slate-700 dark:text-slate-300">{l.note}{l.liters ? ` (${l.liters} L)` : ''}</td>
                    <td className="px-3.5 py-3 text-right text-xs tabular-nums whitespace-nowrap">{l.odometerKm.toLocaleString()} km</td>
                    <td className="px-3.5 py-3 text-right text-xs font-semibold tabular-nums whitespace-nowrap">{fmtCurrency(l.cost)}</td>
                    <td className="px-3.5 py-3 text-xs text-slate-500 tabular-nums whitespace-nowrap">{fmtDateOnly(l.date)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Card className="lg:col-span-5 p-5 space-y-4">
            <div>
              <h2 className="font-semibold text-base text-[#232A3F] dark:text-[#EEF0F6] flex items-center gap-2">
                <Route className="h-4 w-4 text-teal-600" /> Non-Emergency Fleet Route Planner
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Plan supply van, shuttle, and mobile clinic routes using Google Places &amp; Routes API.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Origin</label>
                <PlaceAutocompleteInput
                  value={originText}
                  onChange={setOriginText}
                  placeholder="Search origin campus or depot..."
                  onPlaceSelect={(place) => {
                    setRouteOrigin(place.location);
                  }}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Destination</label>
                <PlaceAutocompleteInput
                  value={destText}
                  onChange={setDestText}
                  placeholder="Search destination clinic or stop..."
                  onPlaceSelect={(place) => {
                    setRouteDest(place.location);
                    setSelectedPlace(place);
                    setWaypointName(place.name);
                  }}
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {HOSPITAL_CAMPUS_HUBS.map((hub) => (
                  <button
                    key={hub.id}
                    type="button"
                    onClick={() => {
                      setDestText(hub.address);
                      setRouteDest(hub.position);
                      setSelectedPlace({
                        name: hub.name,
                        formattedAddress: hub.address,
                        location: hub.position,
                        placeId: hub.id,
                      });
                      setWaypointName(hub.name);
                    }}
                    className="rounded-full border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 px-2.5 py-1 text-[11px] font-medium hover:bg-[#F6F3EC] dark:hover:bg-[#252D42] transition"
                  >
                    {hub.name}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    if (originText.trim()) setRouteOrigin(originText.trim());
                    if (destText.trim()) setRouteDest(destText.trim());
                  }}
                >
                  <Route className="h-4 w-4" /> Compute Route
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    setTripForm({
                      plateNumber: vehicles[0]?.plateNumber ?? '',
                      purpose: '',
                      origin: originText || 'Main Campus',
                      destination: destText || '',
                      driverName: vehicles[0]?.driverName ?? '',
                      distanceKm: routeSummary ? String(Math.round(routeSummary.distanceKm)) : '15',
                    });
                    setTripOpen(true);
                  }}
                >
                  <Navigation className="h-4 w-4" /> Use Route in Dispatch
                </Button>
              </div>

              {routeError && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                  {routeError}
                </div>
              )}

              {routeSummary && (
                <div className="grid grid-cols-2 gap-2.5 rounded-2xl bg-[#CDEFE8]/60 dark:bg-[#7FD1C3]/15 p-3.5 text-xs">
                  <div>
                    <p className="text-[11px] opacity-70">Estimated Distance</p>
                    <p className="text-base font-bold tabular-nums">{routeSummary.distanceKm} km</p>
                  </div>
                  <div>
                    <p className="text-[11px] opacity-70">Estimated Drive Time</p>
                    <p className="text-base font-bold tabular-nums">{routeSummary.durationMin} mins</p>
                  </div>
                </div>
              )}
            </div>

            {/* Firestore Cloud-Synced Logistics Waypoints */}
            <div className="border-t border-[#232A3F]/10 dark:border-[#EEF0F6]/10 pt-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                  <Cloud className="h-3.5 w-3.5 text-teal-600" /> Cloud-Synced Waypoints
                </h3>
                {!firebaseUser && (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={!authReady || signingIn}
                    onClick={() => void signInWithGoogle()}
                    className="py-1 px-2.5 text-xs"
                  >
                    {signingIn ? 'Connecting…' : 'Sign in with Google'}
                  </Button>
                )}
              </div>

              {firebaseUser && selectedPlace && (
                <div className="rounded-xl bg-[#F6F3EC] dark:bg-[#141824] p-3 space-y-2 text-xs">
                  <p className="font-semibold">Save Selected Destination to Firestore</p>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      value={waypointName}
                      onChange={(e) => setWaypointName(e.target.value)}
                      placeholder="Label (e.g. Lab Annex)"
                      className="text-xs py-1.5"
                    />
                    <Select
                      value={waypointCategory}
                      onChange={(e) => setWaypointCategory(e.target.value as LocationCategory)}
                      className="text-xs py-1.5"
                    >
                      <option value="CLINIC">Clinic</option>
                      <option value="DEPOT">Supply Depot</option>
                      <option value="SHUTTLE_STOP">Shuttle Stop</option>
                      <option value="CAMPUS">Campus</option>
                    </Select>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={savingLocation || !waypointName.trim()}
                    className="w-full py-1.5 text-xs"
                    onClick={async () => {
                      setSavingLocation(true);
                      try {
                        const created = await createSavedLocation(firebaseUser.uid, {
                          name: waypointName.trim(),
                          address: selectedPlace.formattedAddress,
                          category: waypointCategory,
                          lat: selectedPlace.location.lat,
                          lng: selectedPlace.location.lng,
                          placeId: selectedPlace.placeId,
                        });
                        setSavedLocations((prev) => [...prev, created]);
                        toast.success('Waypoint saved to Firestore');
                      } catch (err) {
                        toast.error(err instanceof Error ? err.message : 'Failed to save waypoint');
                      } finally {
                        setSavingLocation(false);
                      }
                    }}
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    {savingLocation ? 'Saving…' : 'Save Waypoint'}
                  </Button>
                </div>
              )}

              {firebaseUser ? (
                loadingLocations ? (
                  <p className="text-xs text-slate-500">Loading saved waypoints…</p>
                ) : savedLocations.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Select a destination above to save custom supply depots or shuttle stops to Firestore.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {savedLocations.map((loc) => (
                      <div
                        key={loc.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#232A3F]/10 dark:border-[#EEF0F6]/10 px-3 py-2 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setDestText(loc.address);
                            setRouteDest({ lat: loc.lat, lng: loc.lng });
                          }}
                          className="text-left min-w-0 flex-1"
                        >
                          <p className="font-semibold truncate flex items-center gap-1">
                            <MapPin className="h-3 w-3 text-amber-600 shrink-0" />
                            {loc.name}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">{loc.address}</p>
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${loc.name}`}
                          onClick={async () => {
                            try {
                              await deleteSavedLocation(loc.id);
                              setSavedLocations((prev) => prev.filter((x) => x.id !== loc.id));
                              toast.success('Waypoint removed');
                            } catch (err) {
                              toast.error(err instanceof Error ? err.message : 'Delete failed');
                            }
                          }}
                          className="p-1 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )
              ) : (
                <p className="text-xs text-slate-500">
                  Connect Google sign-in to store and sync custom campus &amp; depot waypoints in Firestore.
                </p>
              )}
            </div>
          </Card>

          <Card className="lg:col-span-7 p-4">
            <HospitalCampusMap
              center={DEFAULT_HOSPITAL_COORDS}
              zoom={13}
              heightClassName="h-[520px]"
              markers={mapMarkers}
              routeOrigin={routeOrigin}
              routeDestination={routeDest}
              onRouteSummary={setRouteSummary}
              onRouteError={setRouteError}
            />
          </Card>
        </div>
      )}

      {vehOpen && (
        <QuickModal title="Register Fleet Vehicle" onClose={() => setVehOpen(false)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Plate Number</label>
                <Input value={vehForm.plateNumber} onChange={(e) => setVehForm({ ...vehForm, plateNumber: e.target.value })} placeholder="DHA-FLT-207" className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Vehicle Type</label>
                <Select value={vehForm.type} onChange={(e) => setVehForm({ ...vehForm, type: e.target.value })} className="mt-1">
                  <option>Linen &amp; Utility Van</option>
                  <option>Mobile Clinic</option>
                  <option>Staff Shuttle</option>
                  <option>Supply Van</option>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Assigned Driver</label>
                <Input value={vehForm.driverName} onChange={(e) => setVehForm({ ...vehForm, driverName: e.target.value })} className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Capacity</label>
                <Input value={vehForm.capacity} onChange={(e) => setVehForm({ ...vehForm, capacity: e.target.value })} placeholder="e.g. 18 Passengers" className="mt-1" />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Primary Route</label>
              <Input value={vehForm.assignedRoute} onChange={(e) => setVehForm({ ...vehForm, assignedRoute: e.target.value })} className="mt-1" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setVehOpen(false)}>Cancel</Button>
              <Button onClick={() => createVehMut.mutate()} disabled={!vehForm.plateNumber.trim()}><Truck className="h-4 w-4" /> Save Vehicle</Button>
            </div>
          </div>
        </QuickModal>
      )}

      {tripOpen && (
        <QuickModal title="Dispatch Fleet Trip" onClose={() => setTripOpen(false)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Vehicle</label>
                <Select value={tripForm.plateNumber} onChange={(e) => setTripForm({ ...tripForm, plateNumber: e.target.value })} className="mt-1">
                  {sortedVehicles.map((v) => <option key={v.id} value={v.plateNumber}>{v.plateNumber} · {v.type}</option>)}
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Driver</label>
                <Input value={tripForm.driverName} onChange={(e) => setTripForm({ ...tripForm, driverName: e.target.value })} className="mt-1" />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Purpose</label>
              <Input value={tripForm.purpose} onChange={(e) => setTripForm({ ...tripForm, purpose: e.target.value })} placeholder="e.g. Diagnostic Annex Sample Transfer" className="mt-1" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Origin</label>
                <Input value={tripForm.origin} onChange={(e) => setTripForm({ ...tripForm, origin: e.target.value })} className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Destination</label>
                <Input value={tripForm.destination} onChange={(e) => setTripForm({ ...tripForm, destination: e.target.value })} className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Distance (km)</label>
                <Input type="number" value={tripForm.distanceKm} onChange={(e) => setTripForm({ ...tripForm, distanceKm: e.target.value })} className="mt-1" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setTripOpen(false)}>Cancel</Button>
              <Button onClick={() => createTripMut.mutate()} disabled={!tripForm.purpose.trim() || !tripForm.destination.trim()}>Dispatch</Button>
            </div>
          </div>
        </QuickModal>
      )}

      {logOpen && (
        <QuickModal title="Log Fuel or Maintenance Entry" onClose={() => setLogOpen(false)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Vehicle</label>
                <Select value={logForm.plateNumber} onChange={(e) => setLogForm({ ...logForm, plateNumber: e.target.value })} className="mt-1">
                  {sortedVehicles.map((v) => <option key={v.id} value={v.plateNumber}>{v.plateNumber}</option>)}
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Entry Type</label>
                <Select value={logForm.entryType} onChange={(e) => setLogForm({ ...logForm, entryType: e.target.value })} className="mt-1">
                  <option value="FUEL">Fuel Refill</option>
                  <option value="MAINTENANCE">Maintenance / Repair</option>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Cost (৳)</label>
                <Input type="number" step="0.01" value={logForm.cost} onChange={(e) => setLogForm({ ...logForm, cost: e.target.value })} className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Liters (if fuel)</label>
                <Input type="number" value={logForm.liters} onChange={(e) => setLogForm({ ...logForm, liters: e.target.value })} className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Odometer (km)</label>
                <Input type="number" value={logForm.odometerKm} onChange={(e) => setLogForm({ ...logForm, odometerKm: e.target.value })} className="mt-1" />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Description</label>
              <Input value={logForm.note} onChange={(e) => setLogForm({ ...logForm, note: e.target.value })} className="mt-1" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setLogOpen(false)}>Cancel</Button>
              <Button onClick={() => createLogMut.mutate()} disabled={!logForm.cost}>Save Entry</Button>
            </div>
          </div>
        </QuickModal>
      )}
    </div>
  );
}
