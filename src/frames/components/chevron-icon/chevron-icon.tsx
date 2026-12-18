import type { JSX } from '@solidjs/web';

/**
 * Chevron icon SVG for collapsible sections.
 *
 * @returns Inline SVG element.
 */
export function ChevronIcon(): JSX.Element {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="12"
      stroke="currentColor"
      stroke-linecap="round"
      stroke-linejoin="round"
      stroke-width="2"
      viewBox="0 0 24 24"
      width="12">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}
