"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const temporary = require("../src/tools/core/temporary-files");
const { hash } = require("../src/project/memory");

async function makeRoot(t) {
    const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "frst-temp-test-")));
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    await fs.mkdir(path.join(root, ".frst-tmp"));
    return root;
}

const exists = file => fs.stat(file).then(() => true, () => false);

test("temporaires : supprimer les créations inchangées, déplacer les modifiées dans kept/", async t => {
        const root = await makeRoot(t);
        for (const name of ["owned.js", "changed.js", "existing.js"]) {
            await fs.writeFile(path.join(root, ".frst-tmp", name), "initial");
        }
        await fs.writeFile(path.join(root, "tmp-user.js"), "initial");
        temporary.trackTemporary(root, ".frst-tmp/owned.js", "initial");
        temporary.trackTemporary(root, ".frst-tmp/changed.js", "initial");
        temporary.trackTemporary(root, "tmp-user.js", "initial");
        await fs.writeFile(path.join(root, ".frst-tmp/changed.js"), "modifié");
        const result = await temporary.cleanupTemporary(root);
        assert.deepEqual(result.removed, [".frst-tmp/owned.js"]);
        assert.deepEqual(result.kept, [".frst-tmp/changed.js"]);
        assert.deepEqual(result.errors, []);
        assert.equal(await exists(path.join(root, ".frst-tmp/owned.js")), false);
        assert.equal(await fs.readFile(path.join(root, ".frst-tmp/kept/changed.js"), "utf8"), "modifié");
        assert.equal(await fs.readFile(path.join(root, ".frst-tmp/existing.js"), "utf8"), "initial");
        assert.equal(await fs.readFile(path.join(root, "tmp-user.js"), "utf8"), "initial");
        assert.deepEqual(await temporary.cleanupTemporary(root), { removed: [], kept: [], errors: [] });
});

test("temporaires : liste de session sur disque, retirée après nettoyage, dossiers vides supprimés", async t => {
        const root = await makeRoot(t);
        const manifest = path.join(root, ".frst-tmp/.sessions", `${temporary.SESSION_ID}.json`);
        await fs.mkdir(path.join(root, ".frst-tmp/sous/dossier"), { recursive: true });
        await fs.writeFile(path.join(root, ".frst-tmp/sous/dossier/a.js"), "a");
        temporary.trackTemporary(root, ".frst-tmp/sous/dossier/a.js", "a");
        const saved = JSON.parse(await fs.readFile(manifest, "utf8"));
        assert.equal(saved.pid, process.pid);
        assert.deepEqual(saved.files.map(item => item.rel), [".frst-tmp/sous/dossier/a.js"]);
        await temporary.cleanupTemporary(root);
        assert.equal(await exists(manifest), false);
        assert.equal(await exists(path.join(root, ".frst-tmp")), false);
});

test("temporaires : fichiers créés pendant une commande suivis, préexistants ignorés", async t => {
        const root = await makeRoot(t);
        await fs.writeFile(path.join(root, ".frst-tmp/avant.txt"), "déjà là");
        const before = await temporary.snapshot(root);
        await fs.writeFile(path.join(root, ".frst-tmp/sortie.bin"), Buffer.from([0, 1, 2]));
        await fs.writeFile(path.join(root, ".frst-tmp/avant.txt"), "réécrit par la commande");
        assert.deepEqual(await temporary.trackNewFiles(root, before), [".frst-tmp/sortie.bin"]);
        const result = await temporary.cleanupTemporary(root);
        assert.deepEqual(result.removed, [".frst-tmp/sortie.bin"]);
        assert.equal(await exists(path.join(root, ".frst-tmp/avant.txt")), true);
});

test("temporaires : session plantée nettoyée au démarrage suivant", async t => {
        const root = await makeRoot(t);
        const deadPid = spawnSync(process.execPath, ["--version"]).pid;
        await fs.mkdir(path.join(root, ".frst-tmp/.sessions"));
        await fs.writeFile(path.join(root, ".frst-tmp/orphelin.js"), "x");
        await fs.writeFile(path.join(root, ".frst-tmp/retouche.js"), "modifié");
        await fs.writeFile(path.join(root, "hors.js"), "x");
        const files = [
            { rel: ".frst-tmp/orphelin.js", hash: hash("x"), mode: "text" },
            { rel: ".frst-tmp/retouche.js", hash: hash("y"), mode: "text" },
            { rel: "hors.js", hash: hash("x"), mode: "text" },
        ];
        await fs.writeFile(path.join(root, ".frst-tmp/.sessions/morte.json"), JSON.stringify({ pid: deadPid, updatedAt: Date.now(), files }));
        await fs.writeFile(path.join(root, ".frst-tmp/.sessions/vivante.json"), JSON.stringify({ pid: process.pid, updatedAt: Date.now(), files: [] }));
        const result = await temporary.sweepOrphans(root);
        assert.deepEqual(result.removed, [".frst-tmp/orphelin.js"]);
        assert.deepEqual(result.kept, [".frst-tmp/retouche.js"]);
        assert.equal(await exists(path.join(root, ".frst-tmp/kept/retouche.js")), true);
        assert.equal(await exists(path.join(root, "hors.js")), true);
        assert.equal(await exists(path.join(root, ".frst-tmp/.sessions/morte.json")), false);
        assert.equal(await exists(path.join(root, ".frst-tmp/.sessions/vivante.json")), true);
        // Une seule fois par dossier et par processus.
        assert.deepEqual(await temporary.sweepOrphans(root), { removed: [], kept: [], errors: [] });
});

test("temporaires : /tmp liste l'origine et clean épargne la session en cours", async t => {
        const root = await makeRoot(t);
        await fs.writeFile(path.join(root, ".frst-tmp/vieux.js"), "v");
        await fs.writeFile(path.join(root, ".frst-tmp/actif.js"), "a");
        temporary.trackTemporary(root, ".frst-tmp/actif.js", "a");
        const owners = Object.fromEntries((await temporary.listTemporary(root)).map(item => [item.rel, item.owner]));
        assert.deepEqual(owners, { ".frst-tmp/actif.js": "session", ".frst-tmp/vieux.js": "non suivi" });
        assert.deepEqual((await temporary.purgeTemporary(root)).removed, [".frst-tmp/vieux.js"]);
        assert.equal(await exists(path.join(root, ".frst-tmp/actif.js")), true);
        await temporary.cleanupTemporary(root);
});
