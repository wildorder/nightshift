import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  API_ENDPOINT_ENV,
  API_TOKEN_ENV,
  API_TOKEN_FILE_ENV,
  hostedStageOf,
  resolveSession,
} from "./resolve.js";
import { NotLoggedInError, type Profile, writeProfile } from "./store.js";

const roots: string[] = [];

const scratch = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), "nightshift-resolve-"));
  roots.push(root);
  return root;
};

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const DEV = "https://api.dev.nightshift.wildorder.dev";

const hostedProfile: Profile = {
  apiEndpoint: DEV,
  authDomain: "nightshift-dev.auth.us-west-2.amazoncognito.com",
  clientId: "client",
  stage: "dev",
};

describe("resolveSession", () => {
  it("opens from the endpoint and a static token, with no profile and no config directory", async () => {
    const root = await scratch();
    const resolved = await resolveSession({
      paths: {
        env: {
          NIGHTSHIFT_CONFIG_DIR: join(root, "absent"),
          [API_ENDPOINT_ENV]: DEV,
          [API_TOKEN_ENV]: "static-token",
        },
      },
    });
    expect(resolved.endpoint).toBe(DEV);
    expect(resolved.profile).toBeUndefined();
    expect(await resolved.tokens.idToken()).toBe("static-token");
    expect(resolved.hostedStage).toBe("dev");
  });

  it("reads the token file on every request, trimmed", async () => {
    const root = await scratch();
    const file = join(root, "token");
    await writeFile(file, "first\n");
    const resolved = await resolveSession({
      paths: {
        env: {
          NIGHTSHIFT_CONFIG_DIR: join(root, "absent"),
          [API_ENDPOINT_ENV]: "http://127.0.0.1:1",
          [API_TOKEN_FILE_ENV]: file,
          [API_TOKEN_ENV]: "ignored",
        },
      },
    });
    expect(await resolved.tokens.idToken()).toBe("first");
    await writeFile(file, " second \n");
    expect(await resolved.tokens.idToken()).toBe("second");
  });

  it("lets the environment win over a profile", async () => {
    const root = await scratch();
    const paths = { env: { NIGHTSHIFT_CONFIG_DIR: join(root, "config") } };
    await writeProfile(hostedProfile, paths);
    const resolved = await resolveSession({
      paths: {
        env: {
          ...paths.env,
          [API_ENDPOINT_ENV]: "https://api.other.invalid",
          [API_TOKEN_ENV]: "env-token",
        },
      },
    });
    expect(resolved.endpoint).toBe("https://api.other.invalid");
    expect(resolved.profile).toBeUndefined();
    expect(resolved.hostedStage).toBeUndefined();
    expect(await resolved.tokens.idToken()).toBe("env-token");
  });

  it("falls back to the profile when the environment is incomplete", async () => {
    const root = await scratch();
    const paths = { env: { NIGHTSHIFT_CONFIG_DIR: join(root, "config") } };
    await writeProfile(hostedProfile, paths);
    for (const env of [
      paths.env,
      { ...paths.env, [API_ENDPOINT_ENV]: DEV },
      { ...paths.env, [API_TOKEN_ENV]: "token" },
      { ...paths.env, [API_ENDPOINT_ENV]: "", [API_TOKEN_ENV]: "token" },
    ]) {
      const resolved = await resolveSession({ paths: { env } });
      expect(resolved.profile).toEqual(hostedProfile);
      expect(resolved.endpoint).toBe(DEV);
      expect(resolved.hostedStage).toBe("dev");
    }
  });

  it("refuses when there is neither", async () => {
    const root = await scratch();
    await expect(
      resolveSession({ paths: { env: { NIGHTSHIFT_CONFIG_DIR: join(root, "none") } } }),
    ).rejects.toBeInstanceOf(NotLoggedInError);
  });

  it("gives no hosted stage for a local profile", async () => {
    const root = await scratch();
    const paths = { env: { NIGHTSHIFT_CONFIG_DIR: join(root, "config") } };
    await writeProfile(
      { apiEndpoint: "http://127.0.0.1:8787", stage: "local", auth: "token", tokenFile: "/t" },
      paths,
    );
    const resolved = await resolveSession({ paths });
    expect(resolved.profile?.stage).toBe("local");
    expect(resolved.hostedStage).toBeUndefined();
  });

  it("gives no hosted stage for a localhost environment endpoint", async () => {
    const resolved = await resolveSession({
      paths: { env: { [API_ENDPOINT_ENV]: "http://localhost:8787", [API_TOKEN_ENV]: "t" } },
    });
    expect(resolved.hostedStage).toBeUndefined();
  });

  it("gives no hosted stage from a hosted profile's stage field alone", async () => {
    const root = await scratch();
    const paths = { env: { NIGHTSHIFT_CONFIG_DIR: join(root, "config") } };
    await writeProfile({ ...hostedProfile, apiEndpoint: "https://api.example.invalid" }, paths);
    expect((await resolveSession({ paths })).hostedStage).toBeUndefined();
  });
});

describe("hostedStageOf", () => {
  it("accepts only the hosted form", () => {
    expect(hostedStageOf(DEV)).toBe("dev");
    expect(hostedStageOf(`${DEV}/`)).toBe("dev");
    expect(hostedStageOf("http://api.dev.nightshift.wildorder.dev")).toBeUndefined();
    expect(hostedStageOf(`${DEV}/v1`)).toBeUndefined();
    expect(hostedStageOf("https://api.dev.nightshift.wildorder.dev.evil.invalid")).toBeUndefined();
    expect(hostedStageOf("https://evil.invalid/api.dev.nightshift.wildorder.dev")).toBeUndefined();
    expect(hostedStageOf("https://api.nightshift.wildorder.dev")).toBeUndefined();
  });
});
