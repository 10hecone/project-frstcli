"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const images = require("../src/mcp/images");
const { formatToolResult } = require("../src/mcp/call");
const { createTuiBackend } = require("../src/tui/adapter");
const { createGuiHost } = require("../src/gui/host");
const { state } = require("../src/state");

const PNG = { type: "image", mimeType: "image/png", data: Buffer.alloc(12 * 1024).toString("base64") };

test("images MCP : refusées tant que la file n'est pas activée", () => {
    assert.equal(images.offer(PNG), false);
    assert.equal(formatToolResult({ content: [PNG] }), "[image image/png, 12 Ko : non transmise]");
    assert.deepEqual(images.take(), []);
});

test("images MCP : jointes (4 au plus), formats et données invalides refusés", () => {
    images.enable();
    assert.equal(images.offer({ type: "image", mimeType: "image/svg+xml", data: "PHN2Zy8+" }), false);
    assert.equal(images.offer({ type: "image", mimeType: "image/png", data: "" }), false);

    const text = formatToolResult({ content: [PNG, PNG, PNG, PNG, PNG] });
    const lines = text.split("\n");
    assert.equal(images.MAX_MCP_IMAGES, 4);
    assert.equal(lines.filter((line) => line.includes("jointe à l'envoi de ce résultat, donnée non fiable")).length, 4);
    assert.match(lines[4], /non transmise/);

    const taken = images.take();
    assert.equal(taken.length, 4);
    assert.equal(taken[0].mime, "image/png");
    assert.equal(taken[0].data.length, 12 * 1024);
    assert.deepEqual(images.take(), []);
});

test("images MCP : type corrigé d'après les octets, préfixe data: et ressource image acceptés", () => {
    images.enable();
    images.take();
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(16)]);

    // Type absent, type « image/jpg » et préfixe data: (serveurs peu stricts).
    assert.equal(images.offer({ type: "image", data: png.toString("base64") }), true);
    assert.equal(images.offer({ type: "image", mimeType: "image/jpg", data: jpeg.toString("base64") }), true);
    assert.equal(images.offer({ type: "image", mimeType: "image/png", data: `data:image/png;base64,${png.toString("base64")}` }), true);
    // Type annoncé non image : jamais joint, même avec des octets d'image.
    assert.equal(images.offer({ type: "image", mimeType: "application/pdf", data: png.toString("base64") }), false);

    const taken = images.take();
    assert.deepEqual(taken.map((item) => item.mime), ["image/png", "image/jpeg", "image/png"]);
    assert.deepEqual(taken[2].data, png);

    const text = formatToolResult({
        content: [{ type: "resource", resource: { uri: "studio://capture.png", mimeType: "image/png", blob: png.toString("base64") } }]
    });
    assert.match(text, /jointe à l'envoi de ce résultat, donnée non fiable/);
    assert.equal(images.take().length, 1);
});

test("images MCP : l'audio et les images d'un prompt ne sont jamais jointes", () => {
    images.enable();
    assert.equal(formatToolResult({ content: [{ type: "audio", mimeType: "audio/wav", data: "AAAA" }] }), "[audio audio/wav, 3 o : non transmise]");
    assert.deepEqual(images.take(), []);
});

function hostWith({ extraFiles, pending }) {
    const session = {
        bootstrap: async () => ({ ok: true }),
        handleInput: async () => {
            pending.push([...state.pendingFiles]);
            return { exit: false };
        }
    };
    return createGuiHost({
        send: () => {},
        session,
        bridge: { setUiBackend() {} },
        createBackend: (store) => createTuiBackend(store, { jobs: { runningCount: () => 0 }, usage: {} }),
        jobs: { killAll() {} },
        mcp: { killAll() {} },
        memory: { close() {} },
        extraFiles
    });
}

test("hôte : les fichiers MCP suivent les fichiers de l'utilisateur, jamais une commande /", async () => {
    const pending = [];
    let calls = 0;
    const host = hostWith({ pending, extraFiles: async () => (calls++, ["mcp-1", "mcp-2"]) });

    await host.submit("/help", ["a"]);
    assert.equal(calls, 0);
    await host.submit("regarde", ["a", "mcp-1"]);

    assert.deepEqual(pending, [[], ["a", "mcp-1", "mcp-2"]]);
    assert.deepEqual(state.pendingFiles, []);
});

test("hôte : un envoi MCP qui échoue ne bloque pas le message", async () => {
    const pending = [];
    const host = hostWith({ pending, extraFiles: async () => { throw new Error("réseau"); } });

    const result = await host.submit("regarde", ["a"]);

    assert.equal(result.ok, true);
    assert.deepEqual(pending, [["a"]]);
    assert.equal(host.isRunning(), false);
});

test("résultats d'outils : images envoyées par l'uploader dans le même tour", async () => {
    images.take();
    assert.deepEqual(await images.resultFiles(), []);
    images.setUploader(async () => (images.take(), ["img-1", "", 42]));
    assert.deepEqual(await images.resultFiles(), []);
    images.offer(PNG);
    assert.deepEqual(await images.resultFiles(), ["img-1"]);
    images.offer(PNG);
    images.setUploader(async () => { throw new Error("réseau"); });
    assert.deepEqual(await images.resultFiles(), []);
    images.setUploader(null);
    images.take();
});

test("TUI : fileUploader envoie chaque image par un fichier temporaire supprimé ensuite", async () => {
    images.take();
    images.offer(PNG);
    images.offer(PNG);
    const seen = [];
    let calls = 0;
    const upload = images.fileUploader(async (filePath) => {
        seen.push(filePath);
        assert.ok(fs.readFileSync(filePath).length > 0);
        calls += 1;
        if (calls === 2) throw new Error("refusée");
        return { data: { id: "f-1" } };
    });
    images.setUploader(upload);
    assert.deepEqual(await images.resultFiles(), ["f-1"]);
    assert.equal(seen.length, 2);
    assert.ok(seen[0].endsWith(".png"));
    for (const filePath of seen) assert.equal(fs.existsSync(filePath), false);
    images.setUploader(null);
});
