"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const { scanAssets, describeAssets } = require("../src/project/assets");

test("/assets : doublons et identifiants absents de la référence", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "frst-assets-"));
    await fs.mkdir(path.join(dir, "src", "shared"), { recursive: true });
    await fs.mkdir(path.join(dir, "node_modules", "x"), { recursive: true });
    await fs.writeFile(path.join(dir, "src", "shared", "Assets.luau"), "return { Coin = \"rbxassetid://1111111\", Jump = 2222222 }\n");
    await fs.writeFile(path.join(dir, "src", "Shop.luau"), "local a = \"rbxassetid://1111111\"\nlocal b = \"rbxassetid://3333333\"\n");
    await fs.writeFile(path.join(dir, "src", "Hud.lua"), "img.Image = 'rbxassetid://3333333'\nsound.SoundId = 'http://www.roblox.com/asset/?id=2222222'\n");
    await fs.writeFile(path.join(dir, "node_modules", "x", "a.lua"), "rbxassetid://9999999\n");

    const result = await scanAssets(dir);
    assert.equal(result.reference.file, "src/shared/Assets.luau");
    assert.deepEqual([...result.ids.keys()].sort(), ["1111111", "2222222", "3333333"]);
    assert.deepEqual(result.ids.get("3333333"), [{ file: "src/Hud.lua", line: 1 }, { file: "src/Shop.luau", line: 2 }]);

    const text = describeAssets(result).join("\n");
    assert.match(text, /3333333 ×2 : src\/Hud\.lua:1, src\/Shop\.luau:2/);
    assert.match(text, /Absents de src\/shared\/Assets\.luau \(1\)/);
    assert.ok(!text.includes("9999999"));
});

test("/assets : projet sans identifiant", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "frst-assets-"));
    const lines = describeAssets(await scanAssets(dir));
    assert.equal(lines.length, 1);
    assert.match(lines[0], /^0 identifiant/);
});
