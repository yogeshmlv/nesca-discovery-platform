"use client";
import { useEffect, useRef } from "react";

interface MapViewProps {
  place: { lat: number; lon: number; label?: string };
  items: any[];
  limit: number;
  choose: (item: any) => void;
}

export default function MapView({ place, items, choose, limit }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    let cleanup = () => {};

    // Dynamically import Leaflet in the browser so SSR never accesses `window`.
    import("leaflet").then((L) => {
      if (!active || !containerRef.current) return;

      const center: [number, number] = [place.lat, place.lon];
      const map = L.map(containerRef.current, { zoomAnimation: false }).setView(
        center,
        14,
      );
      cleanup = () => map.remove();

      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);

      // Blue dot for the user's selected location
      L.circleMarker(center, {
        radius: 9,
        color: "white",
        fillColor: "#3382fa",
        fillOpacity: 1,
      }).addTo(map);

      const bounds = L.latLngBounds([center]);
      items.slice(0, limit).forEach((item, index) => {
        const position: [number, number] = [item.lat, item.lon];
        bounds.extend(position);

        const tooltip = document.createElement("span");
        tooltip.textContent = item.title;

        L.marker(position, {
          icon: L.divIcon({
            className: "pin",
            html: String(index + 1),
            iconSize: [28, 28],
          }),
        })
          .addTo(map)
          .bindTooltip(tooltip)
          .on("click", () => choose(item));
      });

      if (items.length > 0) {
        map.fitBounds(bounds, {
          padding: [30, 30],
          maxZoom: 16,
          animate: false,
        });
      }
    });

    return () => {
      active = false;
      cleanup();
    };
  }, [place, items, choose, limit]);

  return <div className="map" ref={containerRef} />;
}

