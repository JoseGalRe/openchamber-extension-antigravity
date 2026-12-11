/**
 * A Gitea repository, as named in a Git remote.
 */
export type Repository = {
  /**
   * The repository's name, without `.git` (`openchamber-extension-antigravity`).
   */
  readonly name: string;
  /**
   * The user or organization that owns it (`josegalre`).
   */
  readonly owner: string;
};
