import assert from "node:assert/strict";

type Functions = Record<string, { __endpoint: { callableTrigger?: unknown } }>;

export async function checkCallables(
  functions: Functions,
  project: string,
  origin: string,
) {
  const names = Object.keys(functions).filter(
    (name) => functions[name]?.__endpoint.callableTrigger,
  );
  assert.ok(names.length, "No callable functions discovered in the build");
  const base = `https://asia-south1-${project}.cloudfunctions.net`;

  async function check(name: string) {
    const response = await fetch(`${base}/${name}`, {
      method: "OPTIONS",
      redirect: "error",
      signal: AbortSignal.timeout(20000),
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization,content-type",
      },
    });
    assert.ok(
      response.ok,
      `${name} preflight returned ${response.status}. Check Cloud Run invoker IAM.`,
    );
    const allowed = (header: string) =>
      response.headers
        .get("access-control-allow-" + header)
        ?.toLowerCase()
        .split(/\s*,\s*/) ?? [];
    assert.ok(
      allowed("origin").some((value) => value === origin || value === "*"),
      `${name} blocks ${origin}`,
    );
    assert.ok(allowed("methods").includes("post"), `${name} blocks POST`);
    for (const header of ["authorization", "content-type"]) {
      assert.ok(
        allowed("headers").includes(header),
        `${name} blocks ${header}`,
      );
    }
  }

  for (let i = 0; i < names.length; i += 6) {
    await Promise.all(names.slice(i, i + 6).map(check));
  }
  return names.length;
}
