import type { JSX } from '@solidjs/web';

/**
 * Props for a collapsible section with an optional header action.
 */
export type SectionProps = {
  /**
   * Optional action rendered on the right side of the section header.
   */
  readonly action?: JSX.Element;
  /**
   * Section body content.
   */
  readonly children: JSX.Element;
  /**
   * Whether the section starts collapsed.
   */
  readonly defaultCollapsed?: boolean;
  /**
   * Stable, language-independent preference key.
   */
  readonly id: string;
  /**
   * Concise status shown in place of the header action while folded.
   */
  readonly summary?: string | undefined;
  /**
   * Section heading text.
   */
  readonly title: string;
  /**
   * Whether the section spans both columns when its tab lays sections in two (a long list, or content that needs the
   * width).
   */
  readonly wide?: boolean;
};
