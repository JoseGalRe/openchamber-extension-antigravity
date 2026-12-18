/**
 * Props for a horizontal quota/usage meter bar.
 */
export type MeterProps = {
  /**
   * Accessible label for the progress bar.
   */
  readonly label: string;
  /**
   * Tone applied to the filled portion of the bar.
   */
  readonly tone?: 'error' | 'primary' | 'success' | 'warning';
  /**
   * Percentage between 0 and 100. A null share is unknown and has no progress bar.
   */
  readonly value: null | number;
};
