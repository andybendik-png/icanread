import type { SVGProps } from 'react';

/**
 * Custom duotone game icon set (24px grid, currentColor). The soft layer uses
 * `opacity .35`, the crisp layer full color, so icons inherit any theme accent.
 */
type P = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 22, children, ...rest }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden focusable="false" {...rest}>
      {children}
    </svg>
  );
}

const soft = { fill: 'currentColor', opacity: 0.35 } as const;
const solid = { fill: 'currentColor' } as const;
const line = { stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export const Icon = {
  Flame: (p: P) => (
    <Svg {...p}>
      <path {...soft} d="M12 2c1 3.2 5.8 5.6 5.8 11.2A5.8 5.8 0 0 1 12 19a5.8 5.8 0 0 1-5.8-5.8C6.2 9.6 8.6 8 9.4 5.4c1.6 1.4 2 3 2 4.4C12.9 8.4 13 5.2 12 2Z" />
      <path {...solid} d="M12 22a4.6 4.6 0 0 1-4.6-4.6c0-2.9 2.2-4 3-6.1 1 .9 1.4 2 1.4 3 1.2-.9 1.9-2.3 1.8-4 1.8 1.8 3 4 3 7.1A4.6 4.6 0 0 1 12 22Z" />
    </Svg>
  ),
  Bolt: (p: P) => (
    <Svg {...p}>
      <path {...soft} d="M14 2 4 14h7l-1 8 10-12h-7l1-8Z" transform="translate(1 0)" />
      <path {...solid} d="M13 2 3 14h7l-1 8 10-12h-7l1-8Z" />
    </Svg>
  ),
  Star: (p: P) => (
    <Svg {...p}>
      <path {...solid} d="m12 2.5 2.9 6 6.6.8-4.9 4.5 1.3 6.6L12 17.1l-5.9 3.3 1.3-6.6-4.9-4.5 6.6-.8L12 2.5Z" />
      <path fill="#fff" opacity={0.35} d="M12 5.2v11.9l-5.9 3.3 1.3-6.6-4.9-4.5 6.6-.8L12 5.2Z" />
    </Svg>
  ),
  Trophy: (p: P) => (
    <Svg {...p}>
      <path {...line} d="M7 5H4v2a4 4 0 0 0 4 4M17 5h3v2a4 4 0 0 1-4 4" />
      <path {...solid} d="M7 3h10v6a5 5 0 0 1-10 0V3Z" />
      <path {...soft} d="M10 14h4l.6 4h-5.2l.6-4Z" />
      <rect {...solid} x="7" y="18" width="10" height="3" rx="1" />
    </Svg>
  ),
  Chest: (p: P) => (
    <Svg {...p}>
      <path {...soft} d="M3 9a5 5 0 0 1 5-5h8a5 5 0 0 1 5 5v1H3V9Z" />
      <rect {...solid} x="3" y="10" width="18" height="10" rx="2" />
      <rect fill="#000" opacity={0.25} x="3" y="10" width="18" height="2.2" />
      <rect x="10" y="9" width="4" height="5" rx="1" fill="#fff" opacity={0.85} />
    </Svg>
  ),
  Book: (p: P) => (
    <Svg {...p}>
      <path {...soft} d="M12 6c-2-1.6-5-2.2-9-1.6v14c4-.6 7 0 9 1.6V6Z" />
      <path {...solid} d="M12 6c2-1.6 5-2.2 9-1.6v14c-4-.6-7 0-9 1.6V6Z" />
      <path {...line} strokeWidth={1.6} d="M12 6v14" />
    </Svg>
  ),
  Shield: (p: P) => (
    <Svg {...p}>
      <path {...solid} d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3Z" />
      <path fill="#fff" opacity={0.3} d="M12 2v20c-4.6-1.6-8-6-8-11V5l8-3Z" />
    </Svg>
  ),
  Clock: (p: P) => (
    <Svg {...p}>
      <circle {...soft} cx="12" cy="12" r="10" />
      <circle {...line} cx="12" cy="12" r="9" />
      <path {...line} d="M12 7v5l3 2" />
    </Svg>
  ),
  Lock: (p: P) => (
    <Svg {...p}>
      <path {...line} d="M8 10V7a4 4 0 0 1 8 0v3" />
      <rect {...solid} x="4" y="10" width="16" height="11" rx="3" />
      <circle cx="12" cy="15.5" r="1.8" fill="#000" opacity={0.35} />
    </Svg>
  ),
  Unlock: (p: P) => (
    <Svg {...p}>
      <path {...line} d="M8 10V7a4 4 0 0 1 7.7-1.6" />
      <rect {...solid} x="4" y="10" width="16" height="11" rx="3" />
    </Svg>
  ),
  Plus: (p: P) => (
    <Svg {...p}>
      <path {...line} strokeWidth={2.6} d="M12 5v14M5 12h14" />
    </Svg>
  ),
  Swap: (p: P) => (
    <Svg {...p}>
      <path {...line} d="M7 4 3 8l4 4M3 8h13M17 12l4 4-4 4M21 16H8" />
    </Svg>
  ),
  Mic: (p: P) => (
    <Svg {...p}>
      <rect {...solid} x="8.5" y="2" width="7" height="12" rx="3.5" />
      <path {...line} d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </Svg>
  ),
  Pause: (p: P) => (
    <Svg {...p}>
      <rect {...solid} x="6" y="4" width="4" height="16" rx="1.5" />
      <rect {...solid} x="14" y="4" width="4" height="16" rx="1.5" />
    </Svg>
  ),
  Play: (p: P) => (
    <Svg {...p}>
      <path {...solid} d="M7 4.5v15a1 1 0 0 0 1.5.9l12-7.5a1 1 0 0 0 0-1.8l-12-7.5A1 1 0 0 0 7 4.5Z" />
    </Svg>
  ),
  Check: (p: P) => (
    <Svg {...p}>
      <path {...line} strokeWidth={3} d="m4.5 12.5 5 5 10-11" />
    </Svg>
  ),
  Close: (p: P) => (
    <Svg {...p}>
      <path {...line} strokeWidth={2.6} d="M6 6l12 12M18 6 6 18" />
    </Svg>
  ),
  Snowflake: (p: P) => (
    <Svg {...p}>
      <path {...soft} d="m12 4 6.9 4v8L12 20l-6.9-4V8L12 4Z" />
      <path {...line} d="M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17" />
    </Svg>
  ),
  Scroll: (p: P) => (
    <Svg {...p}>
      <path {...soft} d="M6 3h11a3 3 0 0 1 3 3v1h-4V6a3 3 0 0 0-3-3" />
      <path {...solid} d="M6 3a3 3 0 0 0-3 3v1h3v11a3 3 0 0 0 3 3h9a3 3 0 0 0 3-3v-1h-3V6a3 3 0 0 0-3-3H6Z" />
      <path stroke="#000" opacity={0.3} strokeWidth={1.6} strokeLinecap="round" d="M9 9h5M9 12.5h5" />
    </Svg>
  ),
  Headphones: (p: P) => (
    <Svg {...p}>
      <path {...line} d="M4 15v-3a8 8 0 0 1 16 0v3" />
      <rect {...solid} x="3" y="14" width="5" height="7" rx="2" />
      <rect {...solid} x="16" y="14" width="5" height="7" rx="2" />
    </Svg>
  ),
  Users: (p: P) => (
    <Svg {...p}>
      <circle {...soft} cx="16.5" cy="8" r="3.5" />
      <path {...soft} d="M13 20a5 5 0 0 1 9 0Z" />
      <circle {...solid} cx="9" cy="8" r="4" />
      <path {...solid} d="M2 21a7 7 0 0 1 14 0H2Z" />
    </Svg>
  ),
  Gear: (p: P) => (
    <Svg {...p}>
      <path {...solid} d="m10.3 2h3.4l.6 2.6 1.8.8 2.3-1.4 2.4 2.4-1.4 2.3.8 1.8 2.6.6v3.4l-2.6.6-.8 1.8 1.4 2.3-2.4 2.4-2.3-1.4-1.8.8-.6 2.6h-3.4l-.6-2.6-1.8-.8-2.3 1.4-2.4-2.4 1.4-2.3-.8-1.8L2 13.7v-3.4l2.6-.6.8-1.8L4 5.6 6.4 3.2l2.3 1.4 1.8-.8.6-2.6Z" />
      <circle cx="12" cy="12" r="3.2" fill="#000" opacity={0.4} />
    </Svg>
  ),
  Trash: (p: P) => (
    <Svg {...p}>
      <path {...line} d="M4 6h16M9 6V4h6v2" />
      <path {...solid} d="M6 8h12l-1 12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L6 8Z" />
    </Svg>
  ),
  Sparkle: (p: P) => (
    <Svg {...p}>
      <path {...solid} d="M12 2c.6 4.8 2.6 7.2 8 8-5.4.8-7.4 3.2-8 8-.6-4.8-2.6-7.2-8-8 5.4-.8 7.4-3.2 8-8Z" />
      <path {...soft} d="M19 15c.3 2 1 3 3 3.4-2 .3-2.7 1.3-3 3.3-.3-2-1-3-3-3.3 2-.4 2.7-1.4 3-3.4Z" />
    </Svg>
  ),
  Crown: (p: P) => (
    <Svg {...p}>
      <path {...solid} d="m3 7 4.5 4L12 4l4.5 7L21 7l-2 11H5L3 7Z" />
      <rect {...soft} x="5" y="19" width="14" height="2.5" rx="1" />
    </Svg>
  ),
  Target: (p: P) => (
    <Svg {...p}>
      <circle {...soft} cx="12" cy="12" r="10" />
      <circle {...line} cx="12" cy="12" r="6" />
      <circle {...solid} cx="12" cy="12" r="2.5" />
    </Svg>
  ),
  ArrowLeft: (p: P) => (
    <Svg {...p}>
      <path {...line} strokeWidth={2.4} d="M19 12H5m6-6-6 6 6 6" />
    </Svg>
  ),
  ChevronRight: (p: P) => (
    <Svg {...p}>
      <path {...line} strokeWidth={2.4} d="m9 5 7 7-7 7" />
    </Svg>
  ),
  Key: (p: P) => (
    <Svg {...p}>
      <circle {...solid} cx="8" cy="15" r="5" />
      <path {...line} d="m11.5 11.5 8-8M17 6l2.5 2.5M14.5 8.5 16.5 10.5" />
      <circle cx="8" cy="15" r="1.6" fill="#000" opacity={0.35} />
    </Svg>
  ),
  Mail: (p: P) => (
    <Svg {...p}>
      <rect {...soft} x="2.5" y="5" width="19" height="14" rx="3" />
      <path {...line} d="m4 7 8 6 8-6" />
    </Svg>
  ),
  Broom: (p: P) => (
    <Svg {...p}>
      <path {...line} d="M20 3 12 11" />
      <path {...solid} d="M11 10.5 13.5 13c.5 3-1.5 7-5.5 8.5L2.5 16C4 12 8 10 11 10.5Z" />
    </Svg>
  ),
  Edit: (p: P) => (
    <Svg {...p}>
      <path {...solid} d="m15 4 5 5L9 20H4v-5L15 4Z" />
      <path {...soft} d="m13 6 5 5" />
    </Svg>
  ),
  Skip: (p: P) => (
    <Svg {...p}>
      <path {...solid} d="M5 5.5v13a1 1 0 0 0 1.6.8L15 13v5.5h3V5.5h-3V11L6.6 4.7A1 1 0 0 0 5 5.5Z" />
    </Svg>
  ),
  Waveform: (p: P) => (
    <Svg {...p}>
      <path {...line} d="M3 12h1M7 8v8M11 4v16M15 7v10M19 10v4M21 12h0" />
    </Svg>
  ),
  Gem: (p: P) => (
    <Svg {...p}>
      <path {...solid} d="M6 3h12l4 6-10 12L2 9l4-6Z" />
      <path fill="#fff" opacity={0.35} d="M2 9h20L12 21 2 9Z" />
      <path stroke="#000" opacity={0.2} strokeWidth={1.2} d="M2 9h20M9 3l3 6 3-6M12 9v12" />
    </Svg>
  ),
};

export type IconName = keyof typeof Icon;
