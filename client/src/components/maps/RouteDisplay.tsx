import React, { useEffect, useRef, useState } from 'react';
import { useMap, useMapsLibrary } from '@vis.gl/react-google-maps';
import { reportMapsQuotaIfNeeded } from '../../lib/googleMaps';

export interface ComputedRouteSummary {
  distanceMeters: number;
  durationMillis: number;
  distanceKm: number;
  durationMin: number;
}

interface RouteDisplayProps {
  origin: string | google.maps.LatLngLiteral | null;
  destination: string | google.maps.LatLngLiteral | null;
  travelMode?: google.maps.TravelModeString;
  onRouteSummary?: (summary: ComputedRouteSummary | null) => void;
  onRouteError?: (message: string | null) => void;
}

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

function serializeEndpoint(value: string | google.maps.LatLngLiteral | null | undefined): string {
  if (!value) return '';
  if (typeof value === 'string') return value.trim();
  if (value.lat != null && value.lng != null) {
    return `${value.lat},${value.lng}`;
  }
  return '';
}

export function RouteDisplay({
  origin,
  destination,
  travelMode = 'DRIVING',
  onRouteSummary,
  onRouteError,
}: RouteDisplayProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);

  const originRef = useRef(origin);
  const destinationRef = useRef(destination);
  const onRouteSummaryRef = useRef(onRouteSummary);
  const onRouteErrorRef = useRef(onRouteError);

  const [loading, setLoading] = useState(false);

  useEffect(() => {
    originRef.current = origin;
    destinationRef.current = destination;
    onRouteSummaryRef.current = onRouteSummary;
    onRouteErrorRef.current = onRouteError;
  });

  const originKey = serializeEndpoint(origin);
  const destinationKey = serializeEndpoint(destination);

  useEffect(() => {
    if (!originKey || !destinationKey) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;
      inFlightRef.current = null;
      setLoading(false);
      onRouteSummaryRef.current?.(null);
      onRouteErrorRef.current?.(null);
      return;
    }

    if (!routesLib || !map || !originRef.current || !destinationRef.current) {
      return;
    }

    const requestKey = `${originKey}->${destinationKey}:${travelMode}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      setLoading(false);
      return;
    }

    let cancelled = false;
    const reusesInFlight = inFlightRef.current?.key === requestKey;
    let activePromise: ComputeRoutesPromise;

    if (reusesInFlight && inFlightRef.current) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: originRef.current,
        destination: destinationRef.current,
        travelMode,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    setLoading(true);
    onRouteErrorRef.current?.(null);

    activePromise
      .then((res) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        setLoading(false);

        const primaryRoute = res?.routes?.[0];
        if (!primaryRoute) {
          onRouteSummaryRef.current?.(null);
          onRouteErrorRef.current?.('No drivable route found between selected locations.');
          return;
        }

        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#0D9488',
            strokeOpacity: 0.9,
            strokeWeight: 6,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport);
        }

        const distanceMeters = Number(primaryRoute.distanceMeters ?? 0);
        const durationMillis = Number(primaryRoute.durationMillis ?? 0);
        onRouteSummaryRef.current?.({
          distanceMeters,
          durationMillis,
          distanceKm: Math.max(0.1, Number((distanceMeters / 1000).toFixed(1))),
          durationMin: Math.max(1, Math.round(durationMillis / 60000)),
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        setLoading(false);
        onRouteSummaryRef.current?.(null);
        reportMapsQuotaIfNeeded(err);
        onRouteErrorRef.current?.(
          err instanceof Error ? err.message : 'Unable to compute route.',
        );
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, destinationKey, travelMode]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  if (!loading) return null;

  return (
    <div className="pointer-events-none absolute top-3 left-3 z-10 rounded-full bg-[#232A3F]/90 text-white px-3 py-1 text-xs font-medium shadow">
      Calculating route…
    </div>
  );
}
