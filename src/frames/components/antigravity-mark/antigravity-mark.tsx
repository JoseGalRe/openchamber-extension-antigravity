import type { JSX } from '@solidjs/web';

const ANTIGRAVITY_PATH = [
  'M89.6992 93.695C94.3659 97.195 101.366 94.8617 94.9492 88.445',
  'C75.6992 69.7783 79.7825 18.445 55.8659 18.445',
  'C31.9492 18.445 36.0325 69.7783 16.7825 88.445',
  'C9.78251 95.445 17.3658 97.195 22.0325 93.695',
  'C40.1159 81.445 38.9492 59.8617 55.8659 59.8617',
  'C72.7825 59.8617 71.6159 81.445 89.6992 93.695Z',
].join('');

/**
 * Antigravity mark SVG matching `assets/icon.svg`.
 *
 * @returns Inline SVG element.
 */
export function AntigravityMark(): JSX.Element {
  return (
    <svg aria-hidden="true" height="16" viewBox="0 0 24 24" width="16">
      <g transform="translate(-4.208 -4.0182) scale(0.2393)">
        <g transform="translate(12 10)">
          <path d={ANTIGRAVITY_PATH} fill="currentColor" />
        </g>
      </g>
    </svg>
  );
}
