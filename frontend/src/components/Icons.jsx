/* Crisp, custom SVG icon library — zero raw system emojis */

const Base = ({ size = 20, className = "", children, ...rest }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={`ic ${className}`}
    aria-hidden="true"
    {...rest}
  >
    {children}
  </svg>
);

export const BookIcon = (p) => (
  <Base {...p}>
    <path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H10a2 2 0 0 1 2 2v16a2 2 0 0 0-2-2H4.5A2.5 2.5 0 0 0 2 21.5z" />
    <path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H14a2 2 0 0 0-2 2v16a2 2 0 0 1 2-2h5.5A2.5 2.5 0 0 1 22 21.5z" />
  </Base>
);

export const SparklesIcon = (p) => (
  <Base {...p}>
    <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
    <path d="M19 3v3M20.5 4.5h-3M5 17v3M6.5 18.5h-3" />
  </Base>
);

export const ShieldIcon = (p) => (
  <Base {...p}>
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    <path d="M9 12l2 2 4-4" />
  </Base>
);

export const GlobeIcon = (p) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
  </Base>
);

export const VolumeIcon = (p) => (
  <Base {...p}>
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7" />
    <path d="M18.5 5.5a9 9 0 0 1 0 13" />
  </Base>
);

export const StopIcon = (p) => (
  <Base {...p}>
    <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
  </Base>
);

export const SunIcon = (p) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </Base>
);

export const MoonIcon = (p) => (
  <Base {...p}>
    <path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z" />
  </Base>
);

export const ChevronLeftIcon = (p) => (
  <Base {...p}>
    <polyline points="15 18 9 12 15 6" />
  </Base>
);

export const ChevronRightIcon = (p) => (
  <Base {...p}>
    <polyline points="9 18 15 12 9 6" />
  </Base>
);

export const UsersIcon = (p) => (
  <Base {...p}>
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </Base>
);

export const UserIcon = (p) => (
  <Base {...p}>
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </Base>
);

export const DownloadIcon = (p) => (
  <Base {...p}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </Base>
);

export const TrashIcon = (p) => (
  <Base {...p}>
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
  </Base>
);

export const EditIcon = (p) => (
  <Base {...p}>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
  </Base>
);

export const PlusIcon = (p) => (
  <Base {...p}>
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </Base>
);

export const RefreshIcon = (p) => (
  <Base {...p}>
    <polyline points="23 4 23 10 17 10" />
    <path d="M20.5 15a9 9 0 1 1-2.6-9.5L23 10" />
  </Base>
);

export const MenuIcon = (p) => (
  <Base {...p}>
    <line x1="3" y1="6" x2="21" y2="6" />
    <line x1="3" y1="12" x2="21" y2="12" />
    <line x1="3" y1="18" x2="21" y2="18" />
  </Base>
);

export const StarIcon = (p) => (
  <Base {...p}>
    <polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.7 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2" />
  </Base>
);

export const HeartIcon = (p) => (
  <Base {...p}>
    <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z" />
  </Base>
);

export const HandshakeIcon = (p) => (
  <Base {...p}>
    <path d="M11 17l-1.5 1.5a2.1 2.1 0 0 1-3-3L9 13" />
    <path d="M14 14l2.5 2.5a2.1 2.1 0 0 0 3-3L16 10l-3-2-4 3" />
    <path d="M2 12l4-4 4 2M22 12l-4-4-3 1.5" />
  </Base>
);

export const AwardIcon = (p) => (
  <Base {...p}>
    <circle cx="12" cy="8" r="6" />
    <path d="M15.5 12.9L17 22l-5-3-5 3 1.5-9.1" />
  </Base>
);

export const CrownIcon = (p) => (
  <Base {...p}>
    <path d="M3 18h18l-2-11-4.5 4.5L12 5 9.5 11.5 5 7z" />
    <line x1="3" y1="21" x2="21" y2="21" />
  </Base>
);

export const DropletsIcon = (p) => (
  <Base {...p}>
    <path d="M12 2.7l5.7 5.7a8 8 0 1 1-11.4 0z" />
  </Base>
);

export const LeafIcon = (p) => (
  <Base {...p}>
    <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10z" />
    <path d="M2 21c0-3 1.9-5.5 5.1-6.5" />
  </Base>
);

export const PaletteIcon = (p) => (
  <Base {...p}>
    <circle cx="13.5" cy="6.5" r="1" fill="currentColor" />
    <circle cx="17.5" cy="10.5" r="1" fill="currentColor" />
    <circle cx="8.5" cy="7.5" r="1" fill="currentColor" />
    <circle cx="6.5" cy="12.5" r="1" fill="currentColor" />
    <path d="M12 2a10 10 0 0 0 0 20c1.4 0 2.5-1.1 2.5-2.5 0-.6-.2-1.2-.6-1.6-.4-.4-.6-1-.6-1.6 0-1.4 1.1-2.5 2.5-2.5H18a4 4 0 0 0 4-4c0-4.4-4.5-7.8-10-7.8z" />
  </Base>
);

export const WandIcon = (p) => (
  <Base {...p}>
    <path d="M15 4V2M15 16v-2M8 9h2M20 9h2M17.8 6.2l1.4-1.4M17.8 11.8l1.4 1.4M3 21l9-9" />
    <path d="M12.2 6.2L10.8 4.8" />
  </Base>
);

export const RocketIcon = (p) => (
  <Base {...p}>
    <path d="M4.5 16.5c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2.1 0-2.8-.8-.8-2.2-.8-3-.2z" />
    <path d="M12 15l-3-3a22 22 0 0 1 2-3.9A13 13 0 0 1 22 2c0 2.7-.8 7.5-6 11a22 22 0 0 1-4 2z" />
    <path d="M9 12H4s.6-3 2-4c1.6-1.1 5-1 5-1M12 15v5s3-.6 4-2c1.1-1.6 1-5 1-5" />
  </Base>
);

export const CompassIcon = (p) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="10" />
    <polygon points="16.2 7.8 14.1 14.1 7.8 16.2 9.9 9.9 16.2 7.8" />
  </Base>
);

export const DatabaseIcon = (p) => (
  <Base {...p}>
    <ellipse cx="12" cy="5" rx="9" ry="3" />
    <path d="M21 12c0 1.7-4 3-9 3s-9-1.3-9-3" />
    <path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5" />
  </Base>
);

export const ActivityIcon = (p) => (
  <Base {...p}>
    <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
  </Base>
);

export const CheckIcon = (p) => (
  <Base {...p}>
    <polyline points="20 6 9 17 4 12" />
  </Base>
);

export const LockIcon = (p) => (
  <Base {...p}>
    <rect x="3" y="11" width="18" height="11" rx="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </Base>
);

export const LogOutIcon = (p) => (
  <Base {...p}>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <polyline points="16 17 21 12 16 7" />
    <line x1="21" y1="12" x2="9" y2="12" />
  </Base>
);

export const SlidersIcon = (p) => (
  <Base {...p}>
    <line x1="4" y1="21" x2="4" y2="14" />
    <line x1="4" y1="10" x2="4" y2="3" />
    <line x1="12" y1="21" x2="12" y2="12" />
    <line x1="12" y1="8" x2="12" y2="3" />
    <line x1="20" y1="21" x2="20" y2="16" />
    <line x1="20" y1="12" x2="20" y2="3" />
    <line x1="1" y1="14" x2="7" y2="14" />
    <line x1="9" y1="8" x2="15" y2="8" />
    <line x1="17" y1="16" x2="23" y2="16" />
  </Base>
);

export const SmileIcon = (p) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="10" />
    <path d="M8 14s1.5 2 4 2 4-2 4-2" />
    <line x1="9" y1="9" x2="9.01" y2="9" />
    <line x1="15" y1="9" x2="15.01" y2="9" />
  </Base>
);

export const LESSON_ICONS = {
  Honesty: StarIcon,
  Sharing: HandshakeIcon,
  Gratitude: AwardIcon,
  Courage: CrownIcon,
  Kindness: HeartIcon,
  Cleanliness: DropletsIcon,
  "Helping Nature": LeafIcon,
  Curiosity: CompassIcon,
};

export const CHILD_AVATARS = [
  { id: "star", label: "Star", bg: "#FFF0C9", fg: "#D98A00", Icon: StarIcon },
  { id: "crown", label: "Brave", bg: "#FFE4D6", fg: "#C84B2A", Icon: CrownIcon },
  { id: "rocket", label: "Explorer", bg: "#D9F0FF", fg: "#1C64B5", Icon: RocketIcon },
  { id: "heart", label: "Kind", bg: "#FFE0EC", fg: "#C42E68", Icon: HeartIcon },
  { id: "leaf", label: "Nature", bg: "#D5F5E8", fg: "#167A56", Icon: LeafIcon },
  { id: "palette", label: "Artist", bg: "#E8DEFF", fg: "#6A3CD4", Icon: PaletteIcon },
  { id: "compass", label: "Curious", bg: "#DCF4F7", fg: "#14748A", Icon: CompassIcon },
  { id: "smile", label: "Joyful", bg: "#FFF4CC", fg: "#B07200", Icon: SmileIcon },
];

export function ChildAvatarBadge({ avatarId, size = 44 }) {
  const found =
    CHILD_AVATARS.find((a) => a.id === avatarId) || CHILD_AVATARS[0];
  const IconComp = found.Icon;
  return (
    <span
      className="vec-avatar"
      style={{
        width: size,
        height: size,
        background: found.bg,
        color: found.fg,
      }}
    >
      <IconComp size={Math.round(size * 0.52)} />
    </span>
  );
}
