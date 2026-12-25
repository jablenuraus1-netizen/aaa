import React, { useCallback, useEffect, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  APILoadingStatus,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import { MapPin } from 'lucide-react';
import {
  DEFAULT_HOSPITAL_COORDS,
  GOOGLE_MAPS_API_KEY,
  MAPS_ATTRIBUTION_ID,
} from '../../lib/googleMaps';
import { RouteDisplay, type ComputedRouteSummary } from './RouteDisplay';

export interface MapMarkerItem {
  id: string;
  title: string;
  subtitle?: string;
  badge?: string;
  position: google.maps.LatLngLiteral;
  pinColor?: string;
  pinBorder?: string;
  glyphColor?: string;
}

function MapMarkerPin({
  item,
  selected,
  onSelect,
}: {
  item: MapMarkerItem;
  selected: boolean;
  onSelect: (id: string | null) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={item.position}
        title={item.title}
        onClick={() => onSelect(selected ? null : item.id)}
      >
        <Pin
          background={item.pinColor ?? '#0D9488'}
          borderColor={item.pinBorder ?? '#115E59'}
          glyphColor={item.glyphColor ?? '#FFFFFF'}
          scale={selected ? 1.25 : 1.0}
        />
      </AdvancedMarker>
      {selected && marker && (
        <InfoWindow anchor={marker} maxWidth={260} onCloseClick={() => onSelect(null)}>
          <div className="p-0.5 text-[#232A3F] space-y-1">
            {item.badge && (
              <span className="inline-block rounded-full bg-[#CDEFE8] px-2 py-0.5 text-[10px] font-semibold text-[#115E59]">
                {item.badge}
              </span>
            )}
            <p className="text-xs font-bold leading-snug">{item.title}</p>
            {item.subtitle && <p className="text-[11px] text-slate-600 leading-snug">{item.subtitle}</p>}
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function MapCameraSync({ center, zoom }: { center: google.maps.LatLngLiteral; zoom: number }) {
  const map = useMap();
  const lat = center.lat;
  const lng = center.lng;

  useEffect(() => {
    if (!map) return;
    map.panTo({ lat, lng });
    map.setZoom(zoom);
  }, [map, lat, lng, zoom]);

  return null;
}

function MapsStatusOverlay() {
  const status = useApiLoadingStatus();
  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#F6F3EC]/95 dark:bg-[#141824]/95 p-6 text-center">
        <MapPin className="h-7 w-7 text-amber-600 mb-2" />
        <p className="text-sm font-semibold text-[#232A3F] dark:text-[#EEF0F6]">
          Unable to load interactive map
        </p>
        <p className="text-xs text-slate-500 mt-1 max-w-sm">
          Please check your network connection or Google Maps API key configuration.
        </p>
      </div>
    );
  }
  return null;
}

export function MapsProvider({ children }: { children: React.ReactNode }) {
  if (!GOOGLE_MAPS_API_KEY) {
    return <>{children}</>;
  }
  return (
    <APIProvider
      apiKey={GOOGLE_MAPS_API_KEY}
      libraries={['marker', 'places', 'routes']}
      language="en"
      region="BD"
    >
      {children}
    </APIProvider>
  );
}

interface HospitalCampusMapProps {
  center?: google.maps.LatLngLiteral;
  zoom?: number;
  markers?: MapMarkerItem[];
  routeOrigin?: string | google.maps.LatLngLiteral | null;
  routeDestination?: string | google.maps.LatLngLiteral | null;
  onRouteSummary?: (summary: ComputedRouteSummary | null) => void;
  onRouteError?: (message: string | null) => void;
  onMapClick?: (pos: google.maps.LatLngLiteral) => void;
  heightClassName?: string;
}

export function HospitalCampusMap({
  center = DEFAULT_HOSPITAL_COORDS,
  zoom = 13,
  markers = [],
  routeOrigin = null,
  routeDestination = null,
  onRouteSummary,
  onRouteError,
  onMapClick,
  heightClassName = 'h-[400px]',
}: HospitalCampusMapProps) {
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);

  const handleSelect = useCallback((id: string | null) => {
    setSelectedMarkerId(id);
  }, []);

  if (!GOOGLE_MAPS_API_KEY) {
    return (
      <div
        className={`w-full ${heightClassName} rounded-2xl border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#F6F3EC] dark:bg-[#141824] flex flex-col items-center justify-center p-6 text-center`}
      >
        <MapPin className="h-7 w-7 text-slate-400 mb-2" />
        <p className="text-sm font-semibold text-[#232A3F] dark:text-[#EEF0F6]">
          Google Maps API key not configured
        </p>
        <p className="text-xs text-slate-500 mt-1 max-w-md">
          Set <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> in your environment to enable interactive maps, place search, and route planning.
        </p>
      </div>
    );
  }

  return (
    <div
      className={`relative w-full ${heightClassName} rounded-2xl overflow-hidden border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#F6F3EC] dark:bg-[#141824]`}
    >
      <MapsStatusOverlay />
      <GoogleMap
        defaultCenter={center}
        defaultZoom={zoom}
        mapId="DEMO_MAP_ID"
        gestureHandling="greedy"
        internalUsageAttributionIds={[MAPS_ATTRIBUTION_ID]}
        style={{ width: '100%', height: '100%' }}
        onClick={(ev) => {
          setSelectedMarkerId(null);
          if (onMapClick && ev.detail?.latLng) {
            onMapClick({ lat: ev.detail.latLng.lat, lng: ev.detail.latLng.lng });
          }
        }}
      >
        {!routeOrigin && !routeDestination && <MapCameraSync center={center} zoom={zoom} />}

        {markers.map((m) => (
          <MapMarkerPin
            key={m.id}
            item={m}
            selected={selectedMarkerId === m.id}
            onSelect={handleSelect}
          />
        ))}

        <RouteDisplay
          origin={routeOrigin}
          destination={routeDestination}
          travelMode="DRIVING"
          onRouteSummary={onRouteSummary}
          onRouteError={onRouteError}
        />
      </GoogleMap>
    </div>
  );
}
