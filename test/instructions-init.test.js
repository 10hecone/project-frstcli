"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const { initInstructions, initRobloxSettings, detectProjectKinds, template } = require("../src/project/instructions");
const { normalizeSettings, matches } = require("../src/core/hooks");

test("/init roblox : section Roblox et hooks Luau valides, sans rien écraser", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "frst-init-"));

    await initInstructions(dir, { testCommand: "lune run tests", roblox: true });
    const text = await fs.readFile(path.join(dir, "FRSTCLI.md"), "utf8");
    assert.match(text, /## Roblox/);
    assert.match(text, /- Tests : lune run tests/);

    const first = await initRobloxSettings(dir);
    assert.equal(first.created, true);
    const hooks = normalizeSettings(JSON.parse(await fs.readFile(first.path, "utf8")), "project");
    assert.deepEqual(hooks.map(h => h.command), ["selene {file}", "stylua --check {file}"]);
    assert.ok(matches(hooks[0], "edit_file", "src/shared/Util.luau"));
    assert.ok(!matches(hooks[0], "edit_file", "src/index.js"));

    await fs.writeFile(first.path, "{}");
    assert.equal((await initRobloxSettings(dir)).created, false);
    assert.equal(await fs.readFile(first.path, "utf8"), "{}", "fichier existant conservé");

    await fs.rm(path.join(dir, "FRSTCLI.md"));
    await initInstructions(dir, {});
    assert.ok(!(await fs.readFile(path.join(dir, "FRSTCLI.md"), "utf8")).includes("Roblox"));
});

test("/init guidé : types de projet détectés et sections correspondantes", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "frst-kinds-"));
    assert.deepEqual(await detectProjectKinds(dir), []);
    await fs.writeFile(path.join(dir, "package.json"), "{}");
    await fs.writeFile(path.join(dir, "requirements.txt"), "");
    await fs.writeFile(path.join(dir, "wally.toml"), "");
    const kinds = await detectProjectKinds(dir);
    assert.deepEqual(kinds, ["roblox", "node", "python"]);

    const text = template({ kinds });
    assert.match(text, /## Roblox/);
    assert.match(text, /## Node/);
    assert.match(text, /## Python/);
    assert.doesNotMatch(template({ kinds: ["node"] }), /## Python|## Roblox/);
});
