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

export function IconBack() {
  return (
    <svg {...baseProps}>
      <path d="M9.5 3.5 5 8l4.5 4.5" />
      <path d="M5.5 8H13" />
    </svg>
  );
}

export function IconFullscreen() {
  return (
    <svg {...baseProps}>
      <path d="M3 6V3h3M10 3h3v3M13 10v3h-3M6 13H3v-3" />
    </svg>
  );
}

export function IconFullscreenExit() {
  return (
    <svg {...baseProps}>
      <path d="M6 3v3H3M13 6h-3V3M10 13v-3h3M3 10h3v3" />
    </svg>
  );
}

/** Picture-in-Picture: detach stage preview into a floating window. */
export function IconPip() {
  return (
    <svg {...baseProps}>
      <rect x="2.2" y="3" width="11.6" height="9.2" rx="1.3" />
      <rect x="7.8" y="6.8" width="4.6" height="3.6" rx="0.7" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** A beat: one clip on the track. */
export function IconBeatAdd() {
  return (
    <svg {...baseProps}>
      <rect x="2" y="5" width="8" height="6" rx="1.2" />
      <path d="M12.5 5.5v5M10 8h5" />
    </svg>
  );
}

/** A new actor track: stacked lanes and a plus. */
export function IconTrackAdd() {
  return (
    <svg {...baseProps}>
      <path d="M2 4.5h8M2 8h8M2 11.5h5" />
      <path d="M12.5 9v5M10 11.5h5" />
    </svg>
  );
}

/** A still image (PNG frame). */
export function IconImage() {
  return (
    <svg {...baseProps}>
      <rect x="2.5" y="3" width="11" height="10" rx="1.5" />
      <circle cx="6" cy="6.5" r="1.2" />
      <path d="m3 12 3.5-3.5 2.5 2.5 2-2 2.5 2.5" />
    </svg>
  );
}

/** An animated pixel sprite: a little ghost made of squares. */
export function IconPixelSprite() {
  return (
    <svg {...baseProps}>
      <path d="M4 13.5V6.5h1.5V5H7V3.5h2V5h1.5v1.5H12v7l-1.5-1.5L9 13.5 8 12l-1 1.5L5.5 12Z" />
      <path d="M6.5 8h1M9 8h1" />
    </svg>
  );
}

/** A vector drawing (SVG). */
export function IconVector() {
  return (
    <svg {...baseProps}>
      <rect x="2" y="2" width="3" height="3" rx="0.5" />
      <rect x="11" y="11" width="3" height="3" rx="0.5" />
      <path d="M5 3.5c5 0 7.5 2.5 7.5 7.5" />
    </svg>
  );
}

/** Save to a file (JSON). */
export function IconSave() {
  return (
    <svg {...baseProps}>
      <path d="M3 3h8l2 2v8H3Z" />
      <path d="M5.5 3v3h4.5V3M5.5 13V9.5h5V13" />
    </svg>
  );
}

export function IconMore() {
  return (
    <svg {...baseProps} fill="currentColor" stroke="none">
      <circle cx="3.5" cy="8" r="1.3" />
      <circle cx="8" cy="8" r="1.3" />
      <circle cx="12.5" cy="8" r="1.3" />
    </svg>
  );
}

/** Fit the whole montage in the timeline's width. */
export function IconFit() {
  return (
    <svg {...baseProps}>
      <path d="M2 3.5v9M14 3.5v9" />
      <path d="M4.5 8h7M6.5 6l-2 2 2 2M9.5 6l2 2-2 2" />
    </svg>
  );
}

/** The selected item's properties. */
export function IconSliders() {
  return (
    <svg {...baseProps}>
      <path d="M3 4.5h10M3 8h10M3 11.5h10" />
      <circle cx="6" cy="4.5" r="1.4" fill="currentColor" />
      <circle cx="10.5" cy="8" r="1.4" fill="currentColor" />
      <circle cx="5" cy="11.5" r="1.4" fill="currentColor" />
    </svg>
  );
}

/** Elements to drop on the montage: characters, props, motions, FX, music. */
export function IconShapes() {
  return (
    <svg {...baseProps}>
      <circle cx="5" cy="5" r="2.5" />
      <rect x="9" y="2.5" width="5" height="5" rx="1" />
      <path d="M8 9.2 11 14H5Z" />
    </svg>
  );
}

export function IconMinimize() {
  return (
    <svg {...baseProps}>
      <path d="M3.5 8h9" />
    </svg>
  );
}

export function IconUsers() {
  return (
    <svg {...baseProps}>
      <circle cx="6" cy="5.5" r="2.2" />
      <path d="M2 13c.4-2.4 2-3.6 4-3.6s3.6 1.2 4 3.6" />
      <circle cx="11.2" cy="6" r="1.7" />
      <path d="M11 9.4c1.6.1 2.7 1.1 3 3" />
    </svg>
  );
}

export function IconBox() {
  return (
    <svg {...baseProps}>
      <path d="M8 2 13.5 5v6L8 14 2.5 11V5Z" />
      <path d="M2.5 5 8 8l5.5-3M8 8v6" />
    </svg>
  );
}

export function IconMotion() {
  return (
    <svg {...baseProps}>
      <circle cx="11" cy="8" r="2.5" />
      <path d="M2 5.5h5M3.5 8H8M2 10.5h5" />
    </svg>
  );
}

export function IconMusic() {
  return (
    <svg {...baseProps}>
      <path d="M6 12V4l7-1.5v8" />
      <circle cx="4.5" cy="12" r="1.6" />
      <circle cx="11.5" cy="10.5" r="1.6" />
    </svg>
  );
}

/** A video format drawn as its own frame (16:9, 9:16, 1:1). */
export function FormatGlyph({ format, size = 16 }: { format: string; size?: number }) {
  const [w, h] = format === '9:16' ? [7, 12] : format === '1:1' ? [10, 10] : [13, 7.5];
  return (
    <svg {...baseProps} width={size} height={size} style={{ width: size, height: size }}>
      <rect x={(16 - w) / 2} y={(16 - h) / 2} width={w} height={h} rx="1.2" />
    </svg>
  );
}

/** Four arrows from a centre: where a clip stands and goes. */
export function IconPosition() {
  return (
    <svg {...baseProps}>
      <path d="M8 1.5v13M1.5 8h13M6 3.5 8 1.5l2 2M6 12.5l2 2 2-2M3.5 6 1.5 8l2 2M12.5 6l2 2-2 2" />
    </svg>
  );
}

/** A face: how a character looks (style, expression, theme). */
export function IconLook() {
  return (
    <svg {...baseProps}>
      <circle cx="8" cy="8" r="6.2" />
      <path d="M5.6 9.6c.6.9 1.4 1.3 2.4 1.3s1.8-.4 2.4-1.3" />
      <path d="M6 6.2v.4M10 6.2v.4" />
    </svg>
  );
}

/** A sign on a post: the hand props a character holds. */
export function IconHand() {
  return (
    <svg {...baseProps}>
      <rect x="3" y="2" width="10" height="6" rx="1.2" />
      <path d="M8 8v6.5M6 14.5h4" />
    </svg>
  );
}

/** Two clips pushed together over the blank between them: close a gap. */
export function IconCloseGap() {
  return (
    <svg {...baseProps}>
      <rect x="1.5" y="4.5" width="3.5" height="7" rx="1" />
      <rect x="11" y="4.5" width="3.5" height="7" rx="1" />
      <path d="M6.5 8h3M8 6.5 9.5 8 8 9.5" />
    </svg>
  );
}

/** A curved arrow back: undo. */
export function IconUndo() {
  return (
    <svg {...baseProps}>
      <path d="M5.5 3 2.5 6l3 3" />
      <path d="M2.5 6H10a3.5 3.5 0 0 1 0 7H6" />
    </svg>
  );
}

/** A curved arrow forward: redo. */
export function IconRedo() {
  return (
    <svg {...baseProps}>
      <path d="m10.5 3 3 3-3 3" />
      <path d="M13.5 6H6a3.5 3.5 0 0 0 0 7h4" />
    </svg>
  );
}

export function IconDice() {
  return (
    <svg {...baseProps}>
      <rect x="2.5" y="2.5" width="11" height="11" rx="2.5" />
      <circle cx="5.5" cy="5.5" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="8" cy="8" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="10.5" cy="10.5" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconSpot() {
  return (
    <svg {...baseProps}>
      <path d="M6 2h4l-.6 3H6.6z" />
      <path d="M6.6 5L3 14h10L9.4 5" />
    </svg>
  );
}

export function IconLeaf() {
  return (
    <svg {...baseProps}>
      <path d="M3 13c0-6 4-10 10-10 0 6-4 10-10 10z" />
      <path d="M3 13l6-6" />
    </svg>
  );
}

export function IconMixer() {
  return (
    <svg {...baseProps}>
      <path d="M4 2v12M8 2v12M12 2v12" />
      <path d="M2.5 10h3M6.5 5h3M10.5 8h3" />
    </svg>
  );
}
