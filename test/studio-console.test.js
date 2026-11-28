"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { summarizeStudioConsole } = require("../src/mcp/studio-console");

test("console Studio : erreurs répétées regroupées, première pile conservée", () => {
    const text = [
        "12:00:01.100  Démarrage du serveur",
        "12:00:01.200  ServerScriptService.Main:12: attempt to index nil with 'Foo'",
        "12:00:01.201  Stack Begin",
        "12:00:01.202  Script 'ServerScriptService.Main', Line 12",
        "12:00:01.203  Stack End",
        "12:00:02.200  ServerScriptService.Main:12: attempt to index nil with 'Foo'",
        "12:00:02.201  Stack Begin",
        "12:00:02.202  Script 'ServerScriptService.Main', Line 12 - function autre",
        "12:00:02.203  Stack End",
        "12:00:03.000  tick",
        "12:00:03.100  tick",
        "12:00:04.200  ServerScriptService.Main:12: attempt to index nil with 'Foo'"
    ].join("\n");
    const { text: out, grouped } = summarizeStudioConsole(text);
    assert.equal(grouped, 3);
    const lines = out.split("\n");
    assert.equal(lines[1], "12:00:01.200  ServerScriptService.Main:12: attempt to index nil with 'Foo' [x3]");
    assert.equal(lines[3], "12:00:01.202  Script 'ServerScriptService.Main', Line 12");
    assert.ok(!out.includes("function autre"));
    assert.equal(lines[5], "12:00:03.000  tick [x2]");
    assert.match(lines[lines.length - 1], /3 répétition\(s\) regroupée\(s\)/);
});

test("console Studio : texte ordinaire inchangé", () => {
    const text = "a\na\nb";
    assert.deepEqual(summarizeStudioConsole(text), { text, grouped: 0 });
    const roblox = "ServerScriptService.Main:3: oups\nfin";
    assert.equal(summarizeStudioConsole(roblox).text, roblox);
});
