/**
 * The map on the "technician on the way" page, drawn from the design: the
 * streets, the truck, the route still to drive and the restaurant.
 *
 * It is a picture of one moment. Replace it with a live map that follows
 * VisitTracking (lib/types.ts): the truck position, the destination and the
 * arrival time.
 */
export function RouteMap() {
  return (
    <svg
      className="route-map"
      viewBox="0 0 358 190"
      role="img"
      aria-label="Map: the truck is 9 minutes from Palm Diner"
    >
      {/* Main streets, then side streets. */}
      <path
        d="M0 52h358M0 138h358M64 0v190M186 0v190M296 0v190"
        fill="none"
        stroke="#fff"
        strokeWidth="11"
      />
      <path
        d="M0 96h358M126 0v190M242 0v190"
        fill="none"
        stroke="#fff"
        strokeWidth="5"
      />
      {/* The route still to drive. */}
      <path
        className="route-map__route"
        d="M64 164V138H186V52H262"
        fill="none"
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray="1 9"
      />
      {/* The truck. */}
      <circle
        className="route-map__truck"
        cx="64"
        cy="164"
        r="16"
        opacity=".18"
      />
      <circle className="route-map__truck" cx="64" cy="164" r="8" />
      {/* The restaurant. */}
      <path
        className="route-map__pin"
        d="M262 56s11-9.5 11-17a11 11 0 1 0-22 0c0 7.5 11 17 11 17z"
      />
      <circle cx="262" cy="39" r="4" fill="#fff" />
      <text className="route-map__label" x="84" y="169">
        Luis, Truck 1
      </text>
      <text className="route-map__label" x="279" y="30">
        Palm Diner
      </text>
    </svg>
  );
}
