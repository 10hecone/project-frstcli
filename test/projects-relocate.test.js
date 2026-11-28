"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

// Dossier de données isolé : projects.js lit CONFIG.dataDir au chargement.
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "frst-projects-"));
const previousDataDir = process.env.FS_DATA_DIR;
process.env.FS_DATA_DIR = dataDir;
const projects = require("../src/project/projects");

test.after(() => {
    if (previousDataDir === undefined) delete process.env.FS_DATA_DIR;
    else process.env.FS_DATA_DIR = previousDataDir;
    fs.rmSync(dataDir, { recursive: true, force: true });
});

const OLD = path.resolve("ancien-disque", "projet");
const NEW = path.resolve("nouveau-disque", "projet");

test("projects.relocate : les sessions et la confiance suivent le dossier, l'ancien chemin disparaît", async () => {
    await projects.open(OLD);
    await projects.saveSession(OLD, { id: "a", title: "Premier chat" });
    await projects.saveSession(OLD, { id: "b", title: "Second chat" });

    const moved = await projects.relocate(OLD, NEW);
    assert.equal(moved.path, NEW);
    assert.equal(moved.trusted, true);
    assert.deepEqual(moved.sessions.map((s) => s.id), ["b", "a"]);
    assert.equal(await projects.get(OLD), null);
    assert.equal((await projects.get(NEW)).sessions.length, 2);

    // Enregistré sur disque.
    const saved = JSON.parse(fs.readFileSync(projects.FILE, "utf8"));
    assert.ok(Object.values(saved).some((p) => p.path === NEW && p.sessions.length === 2));
    assert.ok(!Object.values(saved).some((p) => p.path === OLD));
});

test("projects.relocate : fusion sans doublon si le nouvel emplacement est déjà connu", async () => {
    const from = path.resolve("fusion", "ancien");
    const to = path.resolve("fusion", "nouveau");
    await projects.saveSession(from, { id: "x" });
    await projects.saveSession(from, { id: "commun" });
    await projects.saveSession(to, { id: "commun" });
    await projects.saveSession(to, { id: "y" });

    const merged = await projects.relocate(from, to);
    const ids = merged.sessions.map((s) => s.id).sort();
    assert.deepEqual(ids, ["commun", "x", "y"]);
    assert.equal(await projects.get(from), null);
});

test("projects.relocate et remove : dossier inconnu", async () => {
    assert.equal(await projects.relocate(path.resolve("jamais-vu"), NEW), null);
    assert.equal(await projects.remove(path.resolve("jamais-vu")), false);
});

test("projects.remove : oublie le dossier et ses sessions", async () => {
    const dir = path.resolve("a-supprimer");
    await projects.saveSession(dir, { id: "z" });
    assert.equal(await projects.remove(dir), true);
    assert.equal(await projects.get(dir), null);
    assert.ok(!(await projects.list()).some((p) => p.path === dir));
});
