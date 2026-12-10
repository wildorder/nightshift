import type { ScopedToken } from "@nightshift/contracts";
import { makeProject } from "@nightshift/core";
import { screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountStudio } from "../test-support.js";

const NOW = "2026-09-28T12:00:00.000Z";

const seedTokens = async (
  stores: Parameters<Parameters<typeof mountStudio>[0]>[0],
  f: Parameters<Parameters<typeof mountStudio>[0]>[1],
  orgId: Parameters<Parameters<typeof mountStudio>[0]>[2],
) => {
  const projectId = f.ids.next("proj");
  await stores.projects.put(makeProject(f, { orgId, name: "foodfly", projectId }));
  const base = (name: string, extra: Partial<ScopedToken>): ScopedToken => ({
    schemaVersion: 1,
    tokenId: f.ids.next("tok"),
    orgId,
    name,
    role: "planner",
    projectIds: [projectId],
    createdBy: { userId: "u7" as ScopedToken["createdBy"]["userId"] },
    createdAt: "2026-09-01T00:00:00.000Z",
    expiresAt: "2026-12-01T00:00:00.000Z",
    ...extra,
  });
  const live = base("live-agent", {});
  await stores.scopedTokens.put(live);
  await stores.scopedTokens.put(base("forever-agent", { expiresAt: null }));
  await stores.scopedTokens.put(base("old-agent", { expiresAt: "2026-09-10T00:00:00.000Z" }));
  await stores.scopedTokens.put(base("dead-agent", { revokedAt: "2026-09-05T00:00:00.000Z" }));
  return { projectId, live };
};

const rowOf = (name: string) => screen.getByText(name).closest("tr") as HTMLElement;

afterEach(() => vi.restoreAllMocks());

describe("organisation tokens", () => {
  it("lists tokens with project names, creator, dates and state", async () => {
    await mountStudio(async (s, f, o) => void (await seedTokens(s, f, o)), "/settings/tokens");
    await waitFor(() => expect(screen.getByText("live-agent")).toBeTruthy());
    const live = within(rowOf("live-agent"));
    expect(live.getByText("foodfly")).toBeTruthy();
    expect(live.getByText("u7")).toBeTruthy();
    expect(live.getByText("2026-09-01T00:00:00.000Z")).toBeTruthy();
    expect(live.getByText("active")).toBeTruthy();
    expect(within(rowOf("forever-agent")).getByText("never")).toBeTruthy();
    expect(within(rowOf("old-agent")).getByText("expired")).toBeTruthy();
    expect(within(rowOf("dead-agent")).getByText("revoked")).toBeTruthy();
  });

  it("is reached from the organisation settings page", async () => {
    await mountStudio(async (s, f, o) => void (await seedTokens(s, f, o)), "/settings");
    await userEvent.click(await screen.findByRole("link", { name: "Organisation tokens" }));
    await waitFor(() => expect(screen.getByText("live-agent")).toBeTruthy());
  });

  it("says so when there is no tokens port", async () => {
    await mountStudio(async () => {}, { at: "/settings/tokens", tokens: false });
    expect(screen.getByText(/not available here/)).toBeTruthy();
  });

  it("revokes only after confirmation", async () => {
    const { stores, orgId } = await mountStudio(
      async (s, f, o) => void (await seedTokens(s, f, o)),
      { at: "/settings/tokens", now: () => NOW },
    );
    await screen.findByText("live-agent");
    const live = (await stores.scopedTokens.listByOrg(orgId)).find((t) => t.name === "live-agent");
    expect(live).toBeDefined();

    await userEvent.click(screen.getByRole("button", { name: "Revoke live-agent" }));
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(
      (await stores.scopedTokens.get(orgId, live?.tokenId as never))?.revokedAt,
    ).toBeUndefined();
    expect(within(rowOf("live-agent")).getByText("active")).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Revoke live-agent" }));
    await userEvent.click(await screen.findByRole("button", { name: "Revoke token" }));
    await waitFor(() => expect(within(rowOf("live-agent")).getByText("revoked")).toBeTruthy());
    expect((await stores.scopedTokens.get(orgId, live?.tokenId as never))?.revokedAt).toBe(NOW);
  });

  it("creates a token, shows the secret once, and keeps it out of every store", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const { stores, orgId, client, location } = await mountStudio(
      async (s, f, o) => void (await seedTokens(s, f, o)),
      { at: "/settings/tokens", now: () => NOW },
    );
    await screen.findByText("live-agent");
    await userEvent.type(screen.getByLabelText("Name"), "fresh");
    expect((screen.getByLabelText("Expires") as HTMLSelectElement).value).toBe("90");
    expect(screen.getByRole("button", { name: "Create token" })).toHaveProperty("disabled", true);
    await userEvent.click(screen.getByLabelText("foodfly"));
    await userEvent.click(screen.getByRole("button", { name: "Create token" }));

    const view = await screen.findByRole("status", { name: "New token" });
    const secret = "nst_fake-secret-value";
    expect(within(view).getByText(secret)).toBeTruthy();
    expect(within(view).getByText(/will not be shown again/)).toBeTruthy();
    await userEvent.click(within(view).getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith(secret);

    const stored = (await stores.scopedTokens.listByOrg(orgId)).find((t) => t.name === "fresh");
    expect(stored?.expiresAt).toBe("2026-12-27T12:00:00.000Z");
    expect(stored?.role).toBe("planner");

    const keys = (s: Storage) => Object.keys(s).flatMap((k) => [k, s.getItem(k) ?? ""]);
    expect([...keys(localStorage), ...keys(sessionStorage)].join("\n")).not.toContain(secret);
    expect(
      JSON.stringify(
        client
          .getQueryCache()
          .getAll()
          .map((q) => q.state),
      ),
    ).not.toContain(secret);
    expect(
      JSON.stringify(
        client
          .getMutationCache()
          .getAll()
          .map((m) => m.state),
      ),
    ).not.toContain(secret);
    expect(location.current).not.toContain(secret);

    await userEvent.click(within(view).getByRole("button", { name: "Close" }));
    expect(screen.queryByText(secret)).toBeNull();
  });

  it("names and offers projects beyond the first page of the organisation's projects", async () => {
    let lateId = "" as ScopedToken["projectIds"][number];
    const { stores, orgId } = await mountStudio(
      async (s, f, o) => {
        for (let n = 0; n < 105; n++) {
          const projectId = f.ids.next("proj");
          await s.projects.put(
            makeProject(f, { orgId: o, name: `proj-${String(n).padStart(3, "0")}`, projectId }),
          );
          lateId = projectId;
        }
        await s.scopedTokens.put({
          schemaVersion: 1,
          tokenId: f.ids.next("tok"),
          orgId: o,
          name: "late-agent",
          role: "planner",
          projectIds: [lateId],
          createdBy: { userId: "u7" as ScopedToken["createdBy"]["userId"] },
          createdAt: "2026-09-01T00:00:00.000Z",
          expiresAt: null,
        });
      },
      { at: "/settings/tokens", now: () => NOW },
    );
    await screen.findByText("late-agent");
    const names = (await stores.projects.listByOrg(orgId, { limit: 200 })).items.map((p) => p.name);
    const lateName = names.find((n) => n === "proj-104") as string;
    await waitFor(() => expect(within(rowOf("late-agent")).getByText(lateName)).toBeTruthy());

    await userEvent.type(screen.getByLabelText("Name"), "late-fresh");
    await userEvent.click(screen.getByLabelText(lateName));
    await userEvent.click(screen.getByRole("button", { name: "Create token" }));
    await screen.findByRole("status", { name: "New token" });
    const stored = (await stores.scopedTokens.listByOrg(orgId)).find(
      (t) => t.name === "late-fresh",
    );
    expect(stored?.projectIds).toEqual([lateId]);
  });
});
