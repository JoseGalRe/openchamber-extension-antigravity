import type { JSX } from '@solidjs/web';

/**
 * Refresh icon SVG.
 *
 * @returns Inline SVG element.
 */
export function RefreshIcon(): JSX.Element {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="14"
      stroke="currentColor"
      stroke-linecap="round"
      stroke-linejoin="round"
      stroke-width="1.8"
      viewBox="0 0 24 24"
      width="14">
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />

      <path d="M21 3v6h-6" />
    </svg>
  );
}
