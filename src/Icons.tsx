/**
 * Crisp inline SVG icons (14x14) and Krabo brand emblem (style-cartouche §3: icons, never emojis).
 */

export function KraboLogo({ size = 26 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      aria-hidden="true"
      shapeRendering="crispEdges"
      style={{ flex: 'none', width: size, height: size }}
    >
      <rect x="11" y="7" width="1.5" height="5" fill="#1A8F86" />
      <rect x="19.5" y="7" width="1.5" height="5" fill="#1A8F86" />
      <rect x="9.5" y="4" width="4.5" height="4.5" fill="#FFFFFF" />
      <rect x="18" y="4" width="4.5" height="4.5" fill="#FFFFFF" />
      <rect x="11" y="5" width="1.5" height="2.5" fill="#171126" />
      <rect x="19.5" y="5" width="1.5" height="2.5" fill="#171126" />
      <rect x="9.5" y="12" width="13" height="2" fill="#2EC4B6" />
      <rect x="7" y="14" width="18" height="7" fill="#2EC4B6" />
      <rect x="14" y="17.5" width="4" height="1.5" fill="#171126" />
      <rect x="2" y="7" width="1.5" height="3.5" fill="#2EC4B6" />
      <rect x="5" y="8" width="1.5" height="2.5" fill="#2EC4B6" />
      <rect x="2" y="10.5" width="4.5" height="1.5" fill="#2EC4B6" />
      <rect x="4.5" y="12" width="2.5" height="3" fill="#1A8F86" />
      <rect x="25.5" y="7" width="1.5" height="3.5" fill="#2EC4B6" />
      <rect x="28.5" y="8" width="1.5" height="2.5" fill="#2EC4B6" />
      <rect x="25.5" y="10.5" width="4.5" height="1.5" fill="#2EC4B6" />
      <rect x="25" y="12" width="2.5" height="3" fill="#1A8F86" />
      <rect x="8" y="21" width="1.5" height="4" fill="#1A8F86" />
      <rect x="11.5" y="21" width="1.5" height="4" fill="#2EC4B6" />
      <rect x="15" y="21" width="1.5" height="4" fill="#1A8F86" />
      <rect x="19" y="21" width="1.5" height="4" fill="#2EC4B6" />
      <rect x="22.5" y="21" width="1.5" height="4" fill="#1A8F86" />
    </svg>
  );
}

const baseProps = {
  viewBox: '0 0 16 16',
  width: 14,
  height: 14,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true as const,
};

export function IconPlay() {
  return (
    <svg {...baseProps} fill="currentColor" stroke="none">
      <path d="M4.5 3.2v9.6L12.5 8 4.5 3.2Z" />
    </svg>
  );
}

export function IconPause() {
  return (
    <svg {...baseProps} fill="currentColor" stroke="none">
      <rect x="4" y="3" width="2.8" height="10" rx="0.6" />
      <rect x="9.2" y="3" width="2.8" height="10" rx="0.6" />
    </svg>
  );
}

export function IconRewind() {
  return (
    <svg {...baseProps}>
      <path d="M3.5 3.5v9" />
      <path d="M12.5 3.5 6.5 8l6 4.5v-9Z" fill="currentColor" />
    </svg>
  );
}

export function IconLoop() {
  return (
    <svg {...baseProps}>
      <path d="M12 5H5.5A2.5 2.5 0 0 0 3 7.5V8" />
      <path d="m10 3 2.3 2-2.3 2" />
      <path d="M4 11h6.5A2.5 2.5 0 0 0 13 8.5V8" />
      <path d="m6 9-2.3 2 2.3 2" />
    </svg>
  );
}

export function IconPlus() {
  return (
    <svg {...baseProps}>
      <path d="M8 3.2v9.6M3.2 8h9.6" />
    </svg>
  );
}

export function IconScissors() {
  return (
    <svg {...baseProps}>
      <circle cx="4.3" cy="11.5" r="1.8" />
      <circle cx="11.7" cy="11.5" r="1.8" />
      <path d="m5.5 10 5-7M10.5 10l-5-7" />
    </svg>
  );
}

export function IconCopy() {
  return (
    <svg {...baseProps}>
      <rect x="5.5" y="5.5" width="7.5" height="7.5" rx="1.2" />
      <path d="M3.5 10.5H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1h6.5a1 1 0 0 1 1 1v.5" />
    </svg>
  );
}

export function IconTrash() {
  return (
    <svg {...baseProps}>
      <path d="M2.8 4.2h10.4M6 4.2V2.8h4v1.4M4.5 4.2l.7 8.8h5.6l.7-8.8" />
    </svg>
  );
}

export function IconChevronLeft() {
  return (
    <svg {...baseProps}>
      <path d="m10 3.5-4.5 4.5 4.5 4.5" />
    </svg>
  );
}

export function IconChevronRight() {
  return (
    <svg {...baseProps}>
      <path d="m6 3.5 4.5 4.5-4.5 4.5" />
    </svg>
  );
}

export function IconDownload() {
  return (
    <svg {...baseProps}>
      <path d="M8 2.8v7.4M5.2 7.5 8 10.4l2.8-2.9M3 13h10" />
    </svg>
  );
}

export function IconUpload() {
  return (
    <svg {...baseProps}>
      <path d="M8 10.4V3M5.2 5.8 8 3l2.8 2.8M3 13h10" />
    </svg>
  );
}

export function IconFilm() {
  return (
    <svg {...baseProps}>
      <rect x="2.2" y="3.2" width="11.6" height="9.6" rx="1.4" />
      <path d="M5 3.2v9.6M11 3.2v9.6M2.2 6.4H5M2.2 9.6H5M11 6.4h2.8M11 9.6h2.8" />
    </svg>
  );
}

export function IconCode() {
  return (
    <svg {...baseProps}>
      <path d="m5.5 4.5-3 3.5 3 3.5M10.5 4.5l3 3.5-3 3.5M9 3.2 7 12.8" />
    </svg>
  );
}

export function IconCamera() {
  return (
    <svg {...baseProps}>
      <rect x="2.2" y="4.2" width="11.6" height="8.6" rx="1.5" />
      <circle cx="8" cy="8.5" r="2.2" />
      <path d="M5.5 4.2 6.4 2.8h3.2l.9 1.4" />
    </svg>
  );
}

export function IconMic() {
  return (
    <svg {...baseProps}>
      <rect x="6" y="2.5" width="4" height="6.5" rx="2" />
      <path d="M3.8 7.8a4.2 4.2 0 0 0 8.4 0M8 12v2M5.8 14h4.4" />
    </svg>
  );
}

export function IconFolder() {
  return (
    <svg {...baseProps}>
      <path d="M2.2 4.2h4l1.3 1.5h6.3v7.1H2.2V4.2Z" />
    </svg>
  );
}

export function IconStar({ filled = false }: { filled?: boolean }) {
  return (
    <svg {...baseProps} fill={filled ? 'currentColor' : 'none'}>
      <path d="m8 2.2 1.75 3.55 3.92.57-2.84 2.76.67 3.9L8 11.14l-3.5 1.84.67-3.9L2.33 6.32l3.92-.57L8 2.2Z" />
    </svg>
  );
}

export function IconTimeline() {
  return (
    <svg {...baseProps}>
      <path d="M2.5 4.5h5v2.2h-5zM6.5 9.2h7v2.2h-7z" fill="currentColor" stroke="none" />
      <path d="M4.5 2.5v11" />
    </svg>
  );
}

export function IconStudio() {
  return (
    <svg {...baseProps}>
      <rect x="2.5" y="2.5" width="11" height="11" rx="2" />
      <circle cx="8" cy="7.5" r="2.2" />
      <path d="M4.5 13c.6-1.6 2-2.4 3.5-2.4s2.9.8 3.5 2.4" />
    </svg>
  );
}

export function IconGrid() {
  return (
    <svg {...baseProps}>
      <rect x="2.5" y="2.5" width="4.2" height="4.2" rx="0.8" />
      <rect x="9.3" y="2.5" width="4.2" height="4.2" rx="0.8" />
      <rect x="2.5" y="9.3" width="4.2" height="4.2" rx="0.8" />
      <rect x="9.3" y="9.3" width="4.2" height="4.2" rx="0.8" />
    </svg>
  );
}

export function IconVolume({ muted = false }: { muted?: boolean }) {
  return (
    <svg {...baseProps}>
      <path d="M3 6.2h2.6L9.4 3.4v9.2L5.6 9.8H3z" />
      {muted ? (
        <path d="M11.6 5.6 14 10.4M14 5.6 11.6 10.4" />
      ) : (
        <path d="M11.5 5.4a3.6 3.6 0 0 1 0 5.2M13.3 3.7a6 6 0 0 1 0 8.6" />
      )}
    </svg>
  );
}

export function IconZoomIn() {
  return (
    <svg {...baseProps}>
      <circle cx="7" cy="7" r="4.3" />
      <path d="m10.3 10.3 3.2 3.2M5.2 7h3.6M7 5.2v3.6" />
    </svg>
  );
}

export function IconZoomOut() {
  return (
    <svg {...baseProps}>
      <circle cx="7" cy="7" r="4.3" />
      <path d="m10.3 10.3 3.2 3.2M5.2 7h3.6" />
    </svg>
  );
}

export function IconChevronDown({ up = false }: { up?: boolean }) {
  return (
    <svg {...baseProps}>
      {up ? <path d="m3.5 10 4.5-4.5 4.5 4.5" /> : <path d="m3.5 6 4.5 4.5 4.5-4.5" />}
    </svg>
  );
}

export function IconStop() {
  return (
    <svg {...baseProps} fill="currentColor" stroke="none">
      <rect x="4" y="4" width="8" height="8" rx="1.2" />
    </svg>
  );
}

/** Grid sizes, like a file browser: nine small squares, four, one big. */
export function IconGridSmall() {
  return (
    <svg {...baseProps} fill="currentColor" stroke="none">
      {[2.5, 6.75, 11].flatMap((y) => [2.5, 6.75, 11].map((x) => <rect key={`${x}-${y}`} x={x} y={y} width="3" height="3" rx="0.6" />))}
    </svg>
  );
}

export function IconGridMedium() {
  return (
    <svg {...baseProps} fill="currentColor" stroke="none">
      {[2.5, 8.75].flatMap((y) => [2.5, 8.75].map((x) => <rect key={`${x}-${y}`} x={x} y={y} width="4.75" height="4.75" rx="0.9" />))}
    </svg>
  );
}

export function IconGridLarge() {
  return (
    <svg {...baseProps} fill="currentColor" stroke="none">
      <rect x="2.5" y="2.5" width="11" height="11" rx="1.6" />
    </svg>
  );
}

export function IconSearch() {
  return (
    <svg {...baseProps}>
      <circle cx="7" cy="7" r="4.2" />
      <path d="M10.2 10.2 13.5 13.5" />
    </svg>
  );
}

export function IconClose() {
  return (
    <svg {...baseProps}>
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  );
}

export function IconSparkle() {
  return (
    <svg {...baseProps}>
      <path d="M8 2.5 9.3 6.7 13.5 8 9.3 9.3 8 13.5 6.7 9.3 2.5 8 6.7 6.7Z" />
    </svg>
  );
}
