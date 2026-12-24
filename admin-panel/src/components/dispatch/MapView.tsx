"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import { Notice, Pill } from "@/components/ui";
import { number } from "@/lib/format";
import {
  clockLabel,
  type Board as BoardData,
  type ToSchedule,
} from "@/lib/scheduling";
import { send } from "@/lib/send";

type Pin = {
  id: string;
  kind: "booked" | "waiting";
  title: string;
  detail: string;
  latitude: number;
  longitude: number;
  locationId: string | null;
  technician?: string;
};

/** Florida's southwest coast, where the sample company works. */
const HOME: [number, number] = [26.4, -81.85];

/**
 * The day on a map: booked visits in green, jobs waiting to be scheduled in
 * amber. A pin can be dragged to the right spot when the address was placed
 * wrongly; the location keeps the new position.
 */
export function MapView({ board }: { board: BoardData }) {
  const holder = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const pins = pinsOf(board);
  const missing =
    board.bookings.filter(
      (item) =>
        item.kind === "visit" &&
        item.status !== "cancelled" &&
        item.latitude === null,
    ).length + board.toSchedule.filter((item) => item.latitude === null).length;

  useEffect(() => {
    const element = holder.current;
    if (!element) return;
    let map: import("leaflet").Map | undefined;
    let stopped = false;
    void import("leaflet").then((L) => {
      if (stopped) return;
      map = L.map(element, { scrollWheelZoom: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      const bounds = L.latLngBounds([]);
      for (const pin of pins) {
        const marker = L.marker([pin.latitude, pin.longitude], {
          draggable: pin.locationId !== null,
          title: pin.title,
          icon: L.divIcon({
            className: `map-pin map-pin--${pin.kind}`,
            html: `<span>${pin.kind === "booked" ? (pin.technician?.[0] ?? "") : "!"}</span>`,
            iconSize: [28, 28],
            iconAnchor: [14, 28],
          }),
        }).addTo(map);
        marker.bindPopup(
          `<b>${escapeHtml(pin.title)}</b><br>${escapeHtml(pin.detail)}`,
        );
        marker.on("dragend", () => {
          const { lat, lng } = marker.getLatLng();
          void send("PATCH", `/locations/${pin.locationId}`, {
            latitude: Math.round(lat * 1e6) / 1e6,
            longitude: Math.round(lng * 1e6) / 1e6,
          }).then((result) => {
            setMessage(
              result.ok
                ? `${pin.title} moved. The pin stays here from now on.`
                : result.error.message,
            );
          });
        });
        bounds.extend([pin.latitude, pin.longitude]);
      }
      if (bounds.isValid()) map.fitBounds(bounds.pad(0.2));
      else map.setView(HOME, 10);
    });
    return () => {
      stopped = true;
      map?.remove();
    };
    // The pins come from the page's data; a new day draws a new map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board.from, board.bookings.length, board.toSchedule.length]);

  return (
    <div className="stack">
      <div className="row">
        <Pill tone="green">Booked, with the technician&apos;s initial</Pill>
        <Pill tone="amber">Waiting to be scheduled</Pill>
        <span className="muted">
          Drag a pin to correct where a restaurant is.
        </span>
      </div>
      {message && <Notice>{message}</Notice>}
      {missing > 0 && (
        <Notice>
          {number(missing)} {missing === 1 ? "place has" : "places have"} no
          position yet. Open the location and save its address to place it.
        </Notice>
      )}
      <div
        ref={holder}
        className="map"
        role="img"
        aria-label="Map of the day"
      />
    </div>
  );
}

function pinsOf(board: BoardData): Pin[] {
  const pins: Pin[] = [];
  for (const item of board.bookings) {
    if (
      item.kind !== "visit" ||
      item.status === "cancelled" ||
      item.latitude === null ||
      item.longitude === null
    ) {
      continue;
    }
    pins.push({
      id: item.id,
      kind: "booked",
      title: item.location ?? "",
      detail: `${clockLabel(item.time)}, ${item.technician}`,
      latitude: item.latitude,
      longitude: item.longitude,
      locationId: item.locationId,
      technician: item.technician,
    });
  }
  for (const item of board.toSchedule as ToSchedule[]) {
    if (item.latitude === null || item.longitude === null) continue;
    pins.push({
      id: item.id,
      kind: "waiting",
      title: item.location,
      detail: `Job ${item.number}, ${item.description}`,
      latitude: item.latitude,
      longitude: item.longitude,
      locationId: null,
    });
  }
  return pins;
}

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ] ?? char,
  );
