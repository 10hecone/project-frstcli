"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { createLintDigest } = require("../src/tools/command/lint-digest");
const { createCollector } = require("../src/tools/command/runner");

test("lint-digest : selene (complet et quiet) et luau-lsp comptés par règle et par fichier", () => {
    const digest = createLintDigest();
    digest.push("warning[unused_variable]: x is assigned a value, but never used\n   ┌─ src/a.lua:3:7\n   │\n");
    digest.push("src/b.lua:1:1: warning[unused_variable]: y\nsrc/b.lua:2:1: error[shadowing]: z\n");
    digest.push("src/c.luau(4,2): TypeError: Unknown global 'w'");
    assert.equal(
        digest.render(),
        "[diagnostics : 4 ; par règle : 2 × unused_variable, 1 × shadowing, 1 × TypeError ; par fichier : src/b.lua (2), src/a.lua (1), src/c.luau (1)]"
    );
});

test("lint-digest : rien sans diagnostic, bilan ajouté seulement si la sortie est coupée", () => {
    const empty = createLintDigest();
    empty.push("tout va bien\n");
    assert.equal(empty.render(), null);

    const line = "src/a.lua:1:1: warning[unused_variable]: x\n";
    const short = createCollector();
    short.push(line);
    assert.doesNotMatch(short.render().output, /\[diagnostics/);
    const long = createCollector();
    for (let i = 0; i < 400; i += 1) long.push(line);
    assert.match(long.render().output, /\[diagnostics : 400 ; par règle : 400 × unused_variable/);
});
