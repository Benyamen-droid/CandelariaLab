const paths: Record<string, string> = {
  map: "m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6m6-3v15m6-12v15",
  changes: "M4 6h16M4 12h10M4 18h10m3-3 4 4m0-4-4 4",
  route:
    "M5 5a2 2 0 1 0 0 .1M19 19a2 2 0 1 0 0-.1M7 5h8a4 4 0 0 1 0 8H9a4 4 0 0 0 0 6h8",
  settings: "M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-5 0v6",
  help: "M9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3m0 3h.01M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20",
  undo: "M8 4 3 9l5 5M3 9h11a6 6 0 0 1 0 12",
  search: "M21 21l-5-5M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14",
  close: "M6 6l12 12M6 18 18 6",
  play: "m8 4 12 8-12 8V4",
  pause: "M8 4v16M16 4v16",
  plus: "M12 4v16M4 12h16",
  inspect: "M12 8v5m0 3h.01M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20",
  download: "M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4",
  reset: "M3 10a9 9 0 1 1 2 9M3 4v6h6",
  check: "m5 12 4 4L19 6",
  street: "M7 2 4 22M17 2l3 20M12 3v3m0 4v3m0 4v3",
  crossing: "M12 2v6m0 8v6M2 12h6m8 0h6M9 9l6 6m0-6-6 6",
  layers: "m12 3 10 5-10 5L2 8l10-5M2 12l10 5 10-5M2 16l10 5 10-5",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  explore:
    "M5 19a2 2 0 1 0 0-.1M12 5a2 2 0 1 0 0-.1M19 14a2 2 0 1 0 0-.1M6.5 17.5l4-10.5m2.8.7 4.4 4.6",
  split: "M3 5h8v14H3zM13 5h8v14h-8z",
  present: "M3 4h18v12H3zM12 16v4m-4 0h8m-6-11 4 3-4 3z",
  expand: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
};
export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name] ?? paths.map} />
    </svg>
  );
}
