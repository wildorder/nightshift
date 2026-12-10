import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { writeProfile } from "@nightshift/persistence/http";
import { afterEach, describe, expect, it } from "vitest";
import { openFreshSession, openSession } from "./session.js";
import {
  createFakeFetch,
  createTestEnvironment,
  signIn,
  type TestEnvironment,
} from "./testing/harness.js";

const live: TestEnvironment[] = [];

afterEach(async () => {
  await Promise.all(live.splice(0).map((created) => created.cleanup()));
});

const DEV = "https://api.dev.nightshift.wildorder.dev";

/** An environment with the env pair set and no config directory written. */
const withEnv = async (extra: Record<string, string>) => {
  const api = createFakeFetch(() => ({ status: 200, body: JSON.stringify({ items: [] }) }));
  const created = await createTestEnvironment({ fetch: api.fetch });
  live.push(created);
  const environment = {
    ...created.environment,
    paths: {
      ...created.environment.paths,
      env: { ...created.environment.paths.env, ...extra },
    },
  };
  return { created, environment, api };
};

describe("sessions from the environment", () => {
  it("opens with endpoint and token and sends the token as the bearer", async () => {
    const { environment, api } = await withEnv({
      NIGHTSHIFT_API_ENDPOINT: DEV,
      NIGHTSHIFT_API_TOKEN: "env-token",
    });
    for (const open of [openSession, openFreshSession]) {
      const session = await open(environment);
      expect(session.profile).toBeUndefined();
      expect(session.endpoint).toBe(DEV);
      expect(session.hostedStage).toBe("dev");
      await session.transport({ method: "GET", path: "/projects" });
      expect(api.requests.at(-1)?.headers.authorization).toBe("Bearer env-token");
    }
    expect((await openFreshSession(environment)).idToken).toBe("env-token");
  });

  it("reads a token file", async () => {
    const { created, environment, api } = await withEnv({});
    const file = join(created.configDir, "..", "env-token");
    await writeFile(file, "file-token\n");
    const env = {
      ...environment,
      paths: {
        ...environment.paths,
        env: {
          ...environment.paths.env,
          NIGHTSHIFT_API_ENDPOINT: "http://localhost:8787",
          NIGHTSHIFT_API_TOKEN_FILE: file,
        },
      },
    };
    const session = await openFreshSession(env);
    expect(session.idToken).toBe("file-token");
    expect(session.hostedStage).toBeUndefined();
    await session.transport({ method: "GET", path: "/projects" });
    expect(api.requests.at(-1)?.headers.authorization).toBe("Bearer file-token");
  });

  it("prefers the environment to a signed-in profile", async () => {
    const { environment, api } = await withEnv({
      NIGHTSHIFT_API_ENDPOINT: DEV,
      NIGHTSHIFT_API_TOKEN: "env-token",
    });
    await signIn(environment);
    const session = await openSession(environment);
    await session.transport({ method: "GET", path: "/projects" });
    expect(session.profile).toBeUndefined();
    expect(api.requests.at(-1)?.headers.authorization).toBe("Bearer env-token");
    expect(api.requests.at(-1)?.url).toContain(DEV);
  });
});

describe("sessions from a profile", () => {
  it("reports the stage of a hosted profile", async () => {
    const { created } = await withEnv({});
    await writeProfile(
      { apiEndpoint: DEV, authDomain: "a.example.invalid", clientId: "c", stage: "dev" },
      created.environment.paths,
    );
    const session = await openSession(created.environment);
    expect(session.profile?.stage).toBe("dev");
    expect(session.endpoint).toBe(DEV);
    expect(session.hostedStage).toBe("dev");
  });

  it("reports no stage for the profile `nightshift local` writes", async () => {
    const { created } = await withEnv({});
    await writeProfile(
      { apiEndpoint: "http://127.0.0.1:8787", stage: "local", auth: "token", tokenFile: "/t" },
      created.environment.paths,
    );
    const session = await openSession(created.environment);
    expect(session.profile?.stage).toBe("local");
    expect(session.hostedStage).toBeUndefined();
  });
});
