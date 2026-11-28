"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { elevatedTimeout, prepare, readOutput, DEFAULT_TIMEOUT_S, MAX_TIMEOUT_S } = require("../mcp-servers/windows-extra/elevated");

test("elevatedTimeout : défaut, plafond, valeurs invalides", () => {
    assert.equal(elevatedTimeout(undefined), DEFAULT_TIMEOUT_S);
    assert.equal(elevatedTimeout(0), DEFAULT_TIMEOUT_S);
    assert.equal(elevatedTimeout(1.5), DEFAULT_TIMEOUT_S);
    assert.equal(elevatedTimeout(30), 30);
    assert.equal(elevatedTimeout(5000), MAX_TIMEOUT_S);
});

test("prepare : script avec BOM, lanceur UAC ; readOutput retire le BOM et coupe les longues sorties", t => {
    const dir = prepare("Write-Output 'é'");
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    assert.equal(fs.readFileSync(path.join(dir, "cmd.ps1"), "utf8"), "\uFEFFWrite-Output 'é'");
    assert.match(fs.readFileSync(path.join(dir, "launcher.ps1"), "utf8"), /-Verb RunAs/);

    assert.equal(readOutput(dir), "", "pas de out.txt");
    fs.writeFileSync(path.join(dir, "out.txt"), "\uFEFFbonjour\r\n");
    assert.equal(readOutput(dir), "bonjour");
    fs.writeFileSync(path.join(dir, "out.txt"), "x".repeat(25_000));
    assert.match(readOutput(dir), /^… \(5000 caractères omis\)\n/);
});

// Le wrapper est lancé ici sans élévation : on vérifie la capture, pas l'UAC.
test("wrapper.ps1 : sortie, erreurs et accents capturés, code de sortie relayé", { skip: process.platform !== "win32" }, t => {
    const run = command => {
        const dir = prepare(command);
        t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
        const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", path.join(dir, "wrapper.ps1")], { windowsHide: true });
        return { code: result.status, output: readOutput(dir) };
    };

    const ok = run("Write-Output 'été'");
    assert.deepEqual(ok, { code: 0, output: "été" });

    const failed = run("Write-Output 'avant'; Write-Error 'oups'; exit 3");
    assert.equal(failed.code, 3);
    assert.match(failed.output, /avant[\s\S]*oups/);

    const thrown = run("throw 'cassé'");
    assert.equal(thrown.code, 1);
    assert.match(thrown.output, /cassé/);
});
