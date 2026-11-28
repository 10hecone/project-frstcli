"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const { diagnose, checkNode, PROGRAMS } = require("../src/cli/doctor");

test("checkNode : 22 et plus requis", () => {
    assert.equal(checkNode("22.1.0").status, "ok");
    assert.equal(checkNode("20.11.0").status, "fail");
});

test("diagnose : programmes absents en avertissement, API en échec, rien laissé dans le projet", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "frst-doctor-"));
    const run = async ({ file, args }) => {
        assert.deepEqual(args, ["--version"]);
        if (file === "git") return { exit_code: 0, output: "git version 2.45.0\n" };
        return { exit_code: null, output: `Programme introuvable : ${file}` };
    };
    const rows = await diagnose(dir, {
        run,
        activeShell: async () => null,
        listAgents: async () => ({ agents: [], error: new Error("Aucune session :\n  connecte-toi") }),
        loadServers: async () => ({ servers: [{ name: "studio" }], warnings: [] })
    });
    const by = Object.fromEntries(rows.map(row => [row.label, row]));

    assert.equal(rows.length, 1 + PROGRAMS.length + 4);
    assert.equal(by.Git.detail, "git version 2.45.0");
    assert.equal(by.selene.status, "warn");
    assert.equal(by.Shell.status, "warn");
    assert.equal(by["Écriture"].status, "ok");
    assert.deepEqual(await fs.readdir(dir), [], "fichier témoin supprimé");
    assert.equal(by.API.status, "fail");
    assert.equal(by.API.detail, "Aucune session : connecte-toi");
    assert.match(by.MCP.detail, /1 configuré\(s\) : studio/);
});
