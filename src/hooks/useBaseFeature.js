import { useState, useEffect, useCallback, useRef } from "react";
import { queryFeatures } from "@esri/arcgis-rest-feature-service";
import layers from "../data/layers";
import { createBaseUnitsClient } from "../lib/baseUnits.mjs";

const client = createBaseUnitsClient({
  queryFeaturesImpl: queryFeatures,
  layerConfig: layers,
});

const useBaseFeature = (initialId, initialLayer, { includeLinked = false } = {}) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(Boolean(initialId));
  const [linkedAddresses, setLinkedAddresses] = useState([]);
  const [linkedBuildings, setLinkedBuildings] = useState([]);
  const [linkedLoading, setLinkedLoading] = useState(false);
  const [error, setError] = useState(null);
  const [request, setRequest] = useState({ id: initialId, layer: initialLayer });
  const seqRef = useRef(0);

  useEffect(() => {
    const seq = ++seqRef.current;
    const { id, layer } = request;

    if (id === null || id === undefined || id === "") {
      setData(null);
      setLinkedAddresses([]);
      setLinkedBuildings([]);
      setError(null);
      setLoading(false);
      setLinkedLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setLinkedAddresses([]);
    setLinkedBuildings([]);
    setLinkedLoading(includeLinked);

    client
      .fetchPrimaryFeature(layer, id)
      .then((feature) => {
        if (seqRef.current !== seq) return;
        setData(feature);
        setLoading(false);

        if (!feature || !includeLinked) {
          setLinkedAddresses(feature && layer === "address" ? [feature] : []);
          setLinkedBuildings([]);
          setLinkedLoading(false);
          return;
        }

        return Promise.all([
          client.fetchLinkedAddresses(layer, feature),
          client.fetchLinkedBuildings(layer, feature),
        ]).then(([addresses, buildings]) => {
          if (seqRef.current !== seq) return;
          setLinkedAddresses(addresses);
          setLinkedBuildings(buildings);
          setLinkedLoading(false);
        });
      })
      .catch((err) => {
        if (seqRef.current !== seq) return;
        setError(err?.message || "Failed to load feature");
        setLoading(false);
        setLinkedLoading(false);
      });
  }, [request, includeLinked]);

  const refetch = useCallback((newId, newLayer) => {
    setRequest((prev) => ({
      id: newId,
      layer: newLayer || prev.layer,
    }));
  }, []);

  const nullify = useCallback(() => {
    seqRef.current += 1;
    setRequest((prev) => ({ ...prev, id: null }));
    setData(null);
    setLinkedAddresses([]);
    setLinkedBuildings([]);
    setError(null);
    setLoading(false);
    setLinkedLoading(false);
  }, []);

  return {
    data,
    loading,
    error,
    linkedAddresses,
    linkedBuildings,
    linkedLoading,
    refetch,
    nullify,
  };
};

export default useBaseFeature;
