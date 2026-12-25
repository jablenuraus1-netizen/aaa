import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { Loader2, MapPin, RotateCw } from 'lucide-react';
import { Input } from '../ui/Primitives';
import { reportMapsQuotaIfNeeded } from '../../lib/googleMaps';
import { useAutocompleteSuggestions } from './useAutocompleteSuggestions';

export interface SelectedPlaceResult {
  name: string;
  formattedAddress: string;
  location: google.maps.LatLngLiteral;
  placeId: string;
}

interface PlaceAutocompleteInputProps {
  value: string;
  onChange: (value: string) => void;
  onPlaceSelect: (place: SelectedPlaceResult) => void;
  placeholder?: string;
  className?: string;
  region?: string;
}

export function PlaceAutocompleteInput({
  value,
  onChange,
  onPlaceSelect,
  placeholder = 'Search address or place...',
  className,
  region = 'bd',
}: PlaceAutocompleteInputProps) {
  const placesLib = useMapsLibrary('places');
  const [open, setOpen] = useState(false);
  const [fetchingDetails, setFetchingDetails] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const { suggestions, isLoading, error, retry, resetSession } =
    useAutocompleteSuggestions(open ? value : '', { region });

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const handleSelect = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      const prediction = suggestion.placePrediction;
      const place = prediction.toPlace();
      setFetchingDetails(true);
      try {
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location'],
        });
        const loc = place.location;
        if (loc) {
          const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
          const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
          const address = place.formattedAddress || prediction.text.text;
          const name = place.displayName || prediction.mainText?.text || address;
          onChange(address);
          onPlaceSelect({
            name,
            formattedAddress: address,
            location: { lat, lng },
            placeId: place.id || prediction.placeId || '',
          });
        }
        setOpen(false);
        resetSession();
      } catch (err) {
        reportMapsQuotaIfNeeded(err);
        console.error('Place detail fetch halted:', err);
      } finally {
        setFetchingDetails(false);
      }
    },
    [placesLib, onChange, onPlaceSelect, resetSession],
  );

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <MapPin className="h-3.5 w-3.5 text-[#232A3F]/50 dark:text-[#EEF0F6]/50 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <Input
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          placeholder={placeholder}
          className={`pl-8 pr-8 ${className ?? ''}`}
        />
        {(isLoading || fetchingDetails) && (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7FD1C3] absolute right-3 top-1/2 -translate-y-1/2" />
        )}
      </div>

      {open && error && (
        <div
          role="alert"
          className="mt-1 flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/50 dark:border-amber-800 px-3 py-2 text-xs text-amber-900 dark:text-amber-200"
        >
          <span>Address suggestions unavailable.</span>
          <button
            type="button"
            onClick={retry}
            className="inline-flex items-center gap-1 font-semibold underline"
          >
            <RotateCw className="h-3 w-3" /> Retry
          </button>
        </div>
      )}

      {open && suggestions.length > 0 && (
        <ul className="absolute left-0 right-0 z-40 mt-1 max-h-56 overflow-y-auto rounded-2xl border border-[#232A3F]/15 dark:border-[#EEF0F6]/15 bg-[#FFFFFF] dark:bg-[#1D2334] shadow-xl py-1 text-xs">
          {suggestions.map((s) => {
            const pred = s.placePrediction;
            if (!pred) return null;
            return (
              <li key={pred.placeId || pred.text.text}>
                <button
                  type="button"
                  onClick={() => void handleSelect(s)}
                  className="w-full text-left px-3 py-2 hover:bg-[#F6F3EC] dark:hover:bg-[#252D42] flex items-start gap-2 transition-colors"
                >
                  <MapPin className="h-3.5 w-3.5 text-[#7FD1C3] shrink-0 mt-0.5" />
                  <span className="truncate text-[#232A3F] dark:text-[#EEF0F6]">{pred.text.text}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
