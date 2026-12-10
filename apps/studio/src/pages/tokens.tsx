/**
 * Settings › organisation tokens (S-01): the org's scoped tokens, issuing one,
 * and revoking one. The secret a create returns is shown once and lives in this
 * component's state alone: no storage, no query cache, no URL.
 */
import type { ProjectId, ScopedToken, ScopedTokenExpiry } from "@nightshift/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useProjects } from "../projects.js";
import { useStudio } from "../studio.js";

const DAY_MS = 86_400_000;
const field = "h-8 rounded-md border border-input bg-background px-2 text-sm";

type ExpiryChoice = "30" | "90" | "365" | "never";
const EXPIRIES: readonly (readonly [ExpiryChoice, string])[] = [
  ["30", "30 days"],
  ["90", "90 days"],
  ["365", "A year"],
  ["never", "Never"],
];

const state = (token: ScopedToken, nowMs: number): "revoked" | "expired" | "active" => {
  if (token.revokedAt !== undefined) return "revoked";
  if (token.expiresAt !== null && Date.parse(token.expiresAt) <= nowMs) return "expired";
  return "active";
};

const STATE_STYLE = {
  active: "text-status-success-foreground",
  expired: "text-muted-foreground",
  revoked: "text-destructive",
} as const;

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export const TokensPage = () => {
  const { tokens, orgId, now } = useStudio();
  const client = useQueryClient();
  const projects = useProjects();
  const list = useQuery({
    queryKey: ["orgTokens", orgId],
    enabled: tokens !== undefined && orgId !== undefined,
    queryFn: async (): Promise<readonly ScopedToken[]> =>
      tokens === undefined || orgId === undefined ? [] : await tokens.list(orgId),
  });

  const [name, setName] = useState("");
  const [chosen, setChosen] = useState<readonly ProjectId[]>([]);
  const [expiry, setExpiry] = useState<ExpiryChoice>("90");
  const [creating, setCreating] = useState(false);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  // The secret: component state only, cleared by closing the view or leaving the page.
  const [issued, setIssued] = useState<{ readonly secret: string; readonly name: string }>();
  const [copied, setCopied] = useState(false);
  const [revoking, setRevoking] = useState<ScopedToken | undefined>(undefined);

  if (tokens === undefined) {
    return <p className="text-muted-foreground">Tokens are not available here.</p>;
  }
  if (orgId === undefined) {
    return (
      <p className="text-muted-foreground">
        This session acts for no organisation with a project yet, so there are no tokens to show.
      </p>
    );
  }

  const projectName = (id: ProjectId): string =>
    projects.data?.find((p) => p.projectId === id)?.name ?? id;
  const nowMs = Date.parse(now());

  const toggle = (id: ProjectId) =>
    setChosen((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : [...current, id],
    );

  const create = async () => {
    setProblem(undefined);
    setCreating(true);
    try {
      const body: ScopedTokenExpiry =
        expiry === "never"
          ? { kind: "never" }
          : { kind: "at", expiresAt: new Date(nowMs + Number(expiry) * DAY_MS).toISOString() };
      const response = await tokens.create(orgId, {
        name: name.trim(),
        projectIds: [...chosen],
        role: "planner",
        // 90 days is the plane's own default: leave it to the plane.
        ...(expiry === "90" ? {} : { expiry: body }),
      });
      setIssued({ secret: response.token, name: response.record.name });
      setCopied(false);
      setName("");
      setChosen([]);
      setExpiry("90");
      await client.invalidateQueries({ queryKey: ["orgTokens", orgId] });
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setCreating(false);
    }
  };

  const revoke = async (token: ScopedToken) => {
    setRevoking(undefined);
    setProblem(undefined);
    try {
      await tokens.revoke(orgId, token.tokenId);
      await client.invalidateQueries({ queryKey: ["orgTokens", orgId] });
    } catch (error) {
      setProblem(messageOf(error));
    }
  };

  const copy = async (secret: string) => {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
    } catch (error) {
      setProblem(`Could not copy: ${messageOf(error)}`);
    }
  };

  const canCreate = name.trim() !== "" && chosen.length > 0 && !creating;

  return (
    <section className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Organisation tokens</h1>
        <p className="text-sm text-muted-foreground">
          <Link to="/settings" className="underline underline-offset-4">
            Organisation settings
          </Link>{" "}
          · a token lets an agent outside Nightshift plan and read the projects you choose.
        </p>
      </header>

      {problem === undefined ? null : (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {problem}
        </p>
      )}

      {issued === undefined ? null : (
        <div
          role="status"
          aria-label="New token"
          className="flex flex-col gap-2 rounded-md border border-border bg-card p-4 text-card-foreground"
        >
          <h2 className="font-medium">Token “{issued.name}” created</h2>
          <code className="break-all rounded-md bg-muted p-2 text-sm text-foreground">
            {issued.secret}
          </code>
          <p className="text-sm text-status-warning-foreground">
            Copy it now: this secret will not be shown again.
          </p>
          <div className="flex gap-2">
            <Button type="button" onClick={() => void copy(issued.secret)}>
              {copied ? "Copied" : "Copy"}
            </Button>
            <Button type="button" variant="outline" onClick={() => setIssued(undefined)}>
              Close
            </Button>
          </div>
        </div>
      )}

      <form
        className="flex flex-col gap-3 rounded-md border border-border bg-card p-4 text-card-foreground"
        onSubmit={(e) => {
          e.preventDefault();
          if (canCreate) void create();
        }}
      >
        <h2 className="font-medium">New token</h2>
        <label className="flex flex-col gap-1 text-sm">
          Name
          <input
            className={`${field} w-72`}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <fieldset className="flex flex-col gap-1 text-sm">
          <legend>Projects</legend>
          {(projects.data ?? []).map((p) => (
            <label key={p.projectId} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={chosen.includes(p.projectId)}
                onChange={() => toggle(p.projectId)}
              />
              {p.name}
            </label>
          ))}
        </fieldset>
        <label className="flex flex-col gap-1 text-sm">
          Expires
          <select
            className={`${field} w-40`}
            value={expiry}
            onChange={(e) => setExpiry(e.target.value as ExpiryChoice)}
          >
            {EXPIRIES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <p className="text-sm text-muted-foreground">Role: planner</p>
        <div>
          <Button type="submit" disabled={!canCreate}>
            Create token
          </Button>
        </div>
      </form>

      {list.isPending ? (
        <p>Loading tokens…</p>
      ) : list.isError ? (
        <p role="alert">Could not read the organisation's tokens.</p>
      ) : list.data.length === 0 ? (
        <p className="text-muted-foreground">No tokens yet.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="text-muted-foreground">
            <tr>
              <th className="p-2">Name</th>
              <th className="p-2">Projects</th>
              <th className="p-2">Created by</th>
              <th className="p-2">Created</th>
              <th className="p-2">Expires</th>
              <th className="p-2">State</th>
              <th className="p-2" />
            </tr>
          </thead>
          <tbody>
            {list.data.map((token) => {
              const s = state(token, nowMs);
              return (
                <tr key={token.tokenId} className="border-t border-border">
                  <td className="p-2">{token.name}</td>
                  <td className="p-2">{token.projectIds.map(projectName).join(", ")}</td>
                  <td className="p-2">{token.createdBy.userId}</td>
                  <td className="p-2">{token.createdAt}</td>
                  <td className="p-2">{token.expiresAt ?? "never"}</td>
                  <td className={`p-2 ${STATE_STYLE[s]}`}>{s}</td>
                  <td className="p-2">
                    {token.revokedAt === undefined ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Revoke ${token.name}`}
                        onClick={() => setRevoking(token)}
                      >
                        Revoke
                      </Button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <Dialog
        open={revoking !== undefined}
        onOpenChange={(open) => !open && setRevoking(undefined)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Revoke “{revoking?.name}”?</DialogTitle>
            <DialogDescription>
              Anything holding this token loses its access at once. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRevoking(undefined)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => revoking !== undefined && void revoke(revoking)}
            >
              Revoke token
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
};
