/**
 * What the control plane asks GitHub, as the Nightshift App (P10, D-P10-02,
 * D-P10-22).
 *
 * `core` names the questions and nothing about how they are answered:
 * `apps/api` implements this over the App's private key; the offline suites
 * implement it with a table.
 */

export interface GitHubAppIdentity {
  readonly slug: string;
  /** Where a customer installs the App on their repositories. */
  readonly installUrl: string;
}

export interface GitHubInstallationFacts {
  /** The account the App is installed on. */
  readonly account: string;
  /** `owner/name`, every repository the installation grants. */
  readonly repositories: readonly string[];
}

export interface GitHubAppClient {
  app(): Promise<GitHubAppIdentity>;
  /** The installation's facts, or `undefined` when GitHub knows no such installation of this App. */
  installation(installationId: number): Promise<GitHubInstallationFacts | undefined>;
  /** The branch's head at GitHub, as the installation sees it; `undefined` for no such branch. */
  branchHead(
    installationId: number,
    repository: string,
    branch: string,
  ): Promise<string | undefined>;
  /** The repository's default branch name at GitHub; `undefined` for no such repository. */
  defaultBranch(installationId: number, repository: string): Promise<string | undefined>;
  /**
   * A short-lived installation token for reading `repositories` (a machine's
   * clone, D-P10-02). Contents read and nothing else; the publisher mints its
   * own, with write, in T4.
   */
  readToken(
    installationId: number,
    repositories: readonly string[],
  ): Promise<{ readonly token: string; readonly expiresAt: string }>;
  /**
   * The publisher's token (D-P10-22): contents write on the one repository a
   * publication intent names, minted in the publisher Lambda and nowhere else.
   */
  writeToken(
    installationId: number,
    repository: string,
  ): Promise<{ readonly token: string; readonly expiresAt: string }>;
}

export interface PullRequestFacts {
  readonly number: number;
  readonly url: string;
  readonly state: "open" | "closed" | "merged";
  /** The head commit of the pull request's branch. */
  readonly head: string;
  readonly base: string;
}

/** The App lacks a permission the call needs (e.g. `pull_requests`). */
export class GitHubAccessMissing extends Error {
  constructor(
    readonly permission: string,
    readonly detail: string,
  ) {
    super(`GitHub access missing: ${permission}: ${detail}`);
    this.name = "GitHubAccessMissing";
  }
}

/** What the publisher asks GitHub to keep a promotion pull request (only the publisher Lambda writes). */
export interface GitHubPromotionClient {
  /** `commits` are those in `head` not in `base`, oldest first; `complete` when all `aheadBy` are listed. */
  compare(
    installationId: number,
    repository: string,
    base: string,
    head: string,
  ): Promise<{
    readonly aheadBy: number;
    readonly behindBy: number;
    readonly commits: readonly {
      readonly sha: string;
      readonly subject: string;
      readonly parents: readonly string[];
      readonly tree: string;
    }[];
    readonly complete: boolean;
  }>;
  /** The tree a commit records; undefined when GitHub has no such commit. */
  commitTree(installationId: number, repository: string, sha: string): Promise<string | undefined>;
  findOpenPullRequest(
    installationId: number,
    repository: string,
    branches: { readonly head: string; readonly base: string },
  ): Promise<PullRequestFacts | undefined>;
  pullRequest(
    installationId: number,
    repository: string,
    number: number,
  ): Promise<PullRequestFacts | undefined>;
  openPullRequest(
    installationId: number,
    repository: string,
    pull: {
      readonly head: string;
      readonly base: string;
      readonly title: string;
      readonly body: string;
    },
  ): Promise<PullRequestFacts>;
  updatePullRequest(
    installationId: number,
    repository: string,
    number: number,
    pull: { readonly title: string; readonly body: string },
  ): Promise<PullRequestFacts>;
}

/**
 * What a server-side start asks GitHub (D-02): separate from `GitHubAppClient`
 * so the fakes of that one need no change. The plane makes the program branch
 * itself, create-only: it never moves, forces or deletes a ref.
 */
export interface GitHubStartClient {
  /** The file's text at `ref`, read with a contents-read token; `undefined` for a 404. */
  fileAt(
    installationId: number,
    repository: string,
    ref: string,
    path: string,
  ): Promise<string | undefined>;
  /**
   * Creates `refs/heads/{branch}` at `sha` with a contents-write token minted
   * for this one repository. When the ref already exists it is left where it
   * stands and its head is returned.
   */
  createBranch(
    installationId: number,
    repository: string,
    branch: string,
    sha: string,
  ): Promise<{ readonly created: true } | { readonly created: false; readonly head: string }>;
  /**
   * As the promotion client's compare: `base` is an ancestor of `head` when the
   * status is ahead or identical, that is `behindBy` is 0.
   */
  compare: GitHubPromotionClient["compare"];
}

/** `owner/name` from the forms a contract's `repository.url` takes. */
export const repositoryNameOf = (url: string): string | undefined => {
  const match =
    /github\.com[/:]([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(url) ??
    /^([^/\s]+)\/([^/\s]+?)(?:\.git)?$/.exec(url);
  return match?.[1] === undefined || match[2] === undefined ? undefined : `${match[1]}/${match[2]}`;
};
