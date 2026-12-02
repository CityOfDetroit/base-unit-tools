import { useState, useEffect } from 'react';
import { geocode } from '@esri/arcgis-rest-geocoding';

export const geocoders = {
  prod: `https://opengis.detroitmi.gov/opengis/rest/services/BaseUnits/BaseUnitGeocoder/GeocodeServer`,
  dev: `https://opengis.detroitmi.gov/opengis/rest/services/BaseUnits/BaseUnitGeocoderDev/GeocodeServer`,
}

export const geocoderUrl = geocoders.prod

const useGeocoder = (initialAddress = '') => {
  const [request, setRequest] = useState({ address: initialAddress, seq: 0 });
  const [feature, setFeature] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const query = request.address?.trim();
    if (!query) {
      setFeature(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    geocode({
      endpoint: geocoderUrl,
      singleLine: query,
      outFields: '*'
    })
      .then(response => {
        if (cancelled) return;
        if (response.candidates && response.candidates.length > 0) {
          setFeature(response.candidates[0]);
        } else {
          setFeature(null);
          setError('No results found...');
        }
        setLoading(false);
      })
      .catch(err => {
        if (cancelled) return;
        setError(typeof err === 'string' ? err : err?.message || 'Unable to search right now.');
        setFeature(null);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [request]);

  const changeAddress = (newAddress) => {
    setRequest((prev) => ({ address: newAddress, seq: prev.seq + 1 }));
  };

  const clearError = () => setError(null);

  return { address: request.address, feature, loading, error, changeAddress, clearError };
};

export default useGeocoder;