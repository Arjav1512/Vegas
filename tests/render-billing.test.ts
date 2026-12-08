// Billing guard (owner, 2026-12-09): render.yaml may only declare Render's free web service. A Blueprint change that
// would start billing fails CI: any plan other than "free" (and a service with no plan, which Render creates on its
// paid default), or any other resource: databases, disks, workers, private services, cron jobs, key-value stores,
// scaling, preview environments. Line-based on purpose (no YAML dependency): unknown keys fail, so a new kind of
// resource is refused until someone looks at it.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Problems that could make the Blueprint cost money; empty when it is free. */
export function billingProblems(yaml: string): string[] {
  const problems: string[] = [];
  const lines = yaml.split(/\r?\n/).map((l) => l.replace(/\s+#.*$/, "").replace(/^#.*$/, ""));
  const value = (l: string) => l.slice(l.indexOf(":") + 1).trim().replace(/^["']|["']$/g, "");
  // Top level: only the services list (and free environment groups).
  for (const l of lines) {
    const top = /^([A-Za-z][\w-]*)\s*:/.exec(l);
    if (top && !["services", "envVarGroups"].includes(top[1]!)) problems.push(`top-level "${top[1]}" is not allowed (databases, previews and the like can cost money)`);
  }
  // Services: each list item under services.
  const services: string[][] = [];
  let inServices = false;
  for (const l of lines) {
    if (/^\S/.test(l)) inServices = /^services\s*:/.test(l);
    else if (inServices && /^\s*-\s/.test(l) && l.search(/-/) <= 2) services.push([l.replace(/-/, " ")]);
    else if (inServices && services.length > 0 && l.trim() !== "") services.at(-1)!.push(l);
  }
  if (services.length !== 1) problems.push(`expected exactly one service, found ${services.length}`);
  for (const [i, service] of services.entries()) {
    const indent = service[0]!.search(/\S/);
    const keys = new Map<string, string>();
    for (const l of service) if (l.search(/\S/) === indent) keys.set(l.trim().split(":")[0]!, value(l));
    const name = keys.get("name") ?? `#${i + 1}`;
    if (keys.get("type") !== "web") problems.push(`service ${name}: type "${keys.get("type")}" is not the free web service (workers, private services, cron jobs and key-value stores are paid)`);
    if (!keys.has("plan")) problems.push(`service ${name}: no plan, so Render would create it on a paid plan`);
    for (const key of ["disk", "scaling", "numInstances", "previewPlan", "previews"]) if (keys.has(key)) problems.push(`service ${name}: "${key}" is not available on the free plan`);
  }
  // Any plan anywhere (services, previews, databases) must be free.
  for (const l of lines) if (/^\s*-?\s*(plan|previewPlan)\s*:/.test(l) && value(l) !== "free") problems.push(`plan "${value(l)}" is not "free"`);
  return problems;
}

const FREE = readFileSync(new URL("../render.yaml", import.meta.url), "utf8");

describe("render.yaml declares only Render's free web service", () => {
  it("the Blueprint in the repo is free", () => {
    expect(billingProblems(FREE)).toEqual([]);
  });

  it.each([
    ["a paid plan", FREE.replace("plan: free", "plan: starter")],
    ["a quoted paid plan", FREE.replace("plan: free", 'plan: "standard"')],
    ["no plan", FREE.replace(/^\s*plan: free.*\n/m, "")],
    ["a disk", FREE.replace("    plan: free", "    plan: free\n    disk:\n      name: data\n      mountPath: /data\n      sizeGB: 1")],
    ["a second instance", FREE.replace("    plan: free", "    plan: free\n    numInstances: 2")],
    ["autoscaling", FREE.replace("    plan: free", "    plan: free\n    scaling:\n      minInstances: 1\n      maxInstances: 3")],
    ["a worker", `${FREE}\n  - type: worker\n    name: jobs\n    plan: free\n    runtime: node\n`],
    ["a cron job", `${FREE}\n  - type: cron\n    name: nightly\n    plan: free\n    schedule: "0 3 * * *"\n`],
    ["a private service", `${FREE}\n  - type: pserv\n    name: inner\n    plan: free\n`],
    ["a key-value store", `${FREE}\n  - type: keyvalue\n    name: cache\n    plan: free\n`],
    ["a database", `${FREE}\ndatabases:\n  - name: vegas-db\n    plan: free\n`],
    ["preview environments", `${FREE}\npreviews:\n  generation: automatic\n`],
    ["a paid preview plan", FREE.replace("    plan: free", "    plan: free\n    previewPlan: starter")],
  ])("refuses %s", (_what, yaml) => {
    expect(billingProblems(yaml)).not.toEqual([]);
  });
});
