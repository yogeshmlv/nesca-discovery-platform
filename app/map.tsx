"use client";
import { useEffect, useRef } from "react";
export default function MapView({ place, items, choose, limit }: any) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true,
      cleanup = () => {};
    import("leaflet").then((L) => {
      if (!active || !el.current) return;
      const center: [number, number] = [place.lat, place.lon];
      const map = L.map(el.current, { zoomAnimation: false }).setView(center, 14);
      cleanup = () => {
        map.remove();
      };
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      L.circleMarker(center, {
        radius: 9,
        color: "white",
        fillColor: "#3382fa",
        fillOpacity: 1,
      }).addTo(map);
      const bounds = L.latLngBounds([center]);
      items.slice(0,limit).forEach((a: any, i: number) => {
        const pos: [number, number] = [a.lat, a.lon];
        bounds.extend(pos);
        const label = document.createElement("span");
        label.textContent = a.title;
        L.marker(pos, {
          icon: L.divIcon({
            className: "pin",
            html: String(i + 1),
            iconSize: [28, 28],
          }),
        })
          .addTo(map)
          .bindTooltip(label)
          .on("click", () => choose(a));
      });
      if (items.length)
        map.fitBounds(bounds, { padding: [30, 30], maxZoom: 16, animate: false });
    });
    return () => {
      active = false;
      cleanup();
    };
  }, [place, items, choose, limit]);
  return <div className="map" ref={el} />;
}

