/** Simple line icons for the menu (drawn for this app). */
const PATHS = {
  map: <><path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4Z" /><path d="M9 4v14M15 6v14" /></>,
  auction: <><path d="m13.5 4.5 6 6M10 8l6 6M14.5 3.5 9 9M20.5 9.5 15 15" /><path d="M12.5 11.5 4 20M12 21h9" /></>,
  develop: <><path d="M4 21V9l7-3v15M11 21V3l9 4v14M2.5 21h19" /><path d="M14.5 10.5h2M14.5 14h2M14.5 17.5h2M7 12.5h1.5M7 16h1.5" /></>,
  guide: <><path d="M12 4v17M7 21h10M4.5 7.5 12 6l7.5 1.5" /><path d="M4.5 7.5 2 14a2.7 2.7 0 0 0 5 0L4.5 7.5ZM19.5 7.5 17 14a2.7 2.7 0 0 0 5 0l-2.5-6.5Z" /></>,
  members: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8" /></>,
  logout: <><path d="M12 3v8.5" /><path d="M7.2 6.3a7.5 7.5 0 1 0 9.6 0" /></>,
  home: <><path d="M3.5 11.5 12 4l8.5 7.5M6 9.5V20h12V9.5" /><path d="M10 20v-5.5h4V20" /></>,
} as const;

export type IconName = keyof typeof PATHS;

export default function Icon({ name, className = "h-6 w-6" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
