"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { auth } = require("../src/api/auth");
const rest = require("../src/api/rest");

const originalFetch = global.fetch;

test.after(() => {
    global.fetch = originalFetch;
});

function prepareAuth() {
    auth.accessToken = "test-token";
    auth.expiresAt = Date.now() + 300_000;
    auth.deviceId = "test-device";
}

const FILES = [
    { path: "SKILL.md", data: Buffer.from("---\nname: demo\n---\n") },
    { path: "references/a.md", data: Buffer.from("A") }
];

test("uploadSkill : POST /skills multipart, un champ files par fichier sous « slug/chemin »", { concurrency: false }, async () => {
    prepareAuth();
    let seen;
    global.fetch = async (url, init) => {
        seen = { url, init };
        return new Response(JSON.stringify({ id: "s1", name: "demo" }), { status: 201 });
    };

    const skill = await rest.uploadSkill("demo", FILES);
    assert.deepEqual(skill, { id: "s1", name: "demo" });
    assert.match(seen.url, /\/skills$/);
    assert.equal(seen.init.method, "POST");
    assert.equal(seen.init.headers.Authorization, "Bearer test-token");
    // fetch ajoute lui-même la frontière multipart.
    assert.equal(seen.init.headers["Content-Type"], undefined);

    // L'API refuse « files[] » (HTTP 400) : le champ doit s'appeler « files ».
    assert.deepEqual(seen.init.body.getAll("files[]"), []);
    const parts = seen.init.body.getAll("files");
    assert.deepEqual(parts.map((part) => part.name), ["demo/SKILL.md", "demo/references/a.md"]);
    assert.equal(await parts[1].text(), "A");
});

test("uploadSkill : un 409 remonte avec son statut, un 401 relance une fois", { concurrency: false }, async () => {
    prepareAuth();
    global.fetch = async () => new Response("existe", { status: 409 });
    await assert.rejects(rest.uploadSkill("demo", FILES), (error) => error.status === 409 && /POST \/skills/.test(error.message));

    let calls = 0;
    global.fetch = async () => {
        calls += 1;
        // Le renouvellement du jeton (forcé au second essai) est court-circuité :
        // pas de réseau ni d'écriture de la session sur le disque dans ce test.
        auth.pending = Promise.resolve();
        return calls === 1 ? new Response("", { status: 401 }) : new Response(JSON.stringify({ id: "s2" }), { status: 201 });
    };
    try {
        assert.deepEqual(await rest.uploadSkill("demo", FILES), { id: "s2" });
        assert.equal(calls, 2);
    } finally {
        auth.pending = null;
    }
});
