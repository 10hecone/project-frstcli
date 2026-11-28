"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { recordTools, recordMessage, describeCost, resetCost } = require("../src/core/cost");

test("cost : par message et par outil, outil le plus lourd en premier", () => {
    resetCost();
    assert.deepEqual(describeCost(), ["Aucun message envoyé pendant cette session."]);

    recordTools([{ name: "read_file" }, { name: "run_command" }], [{ output: "x".repeat(300) }, { output: "y".repeat(100) }]);
    recordTools([{ name: "read_file" }], [{ output: "z".repeat(300) }]);
    recordMessage("corrige   le\nbug", { requests: 0, chars: 0 }, { requests: 3, chars: 7000 });
    recordMessage("sans requête", { requests: 3, chars: 7000 }, { requests: 3, chars: 7000 });

    const lines = describeCost();
    assert.match(lines[1], /1\. 7.000 car\. \(≈ 2.000\), 3 requête\(s\) : corrige le bug/);
    assert.ok(!lines.some(line => line.includes("sans requête")));
    const tools = lines.slice(lines.indexOf("Par outil (résultats renvoyés au modèle) :") + 1);
    assert.match(tools[0], /read_file : 600 car\. en 2 appel\(s\), 86 %/);
    assert.match(tools[1], /run_command : 100 car\. en 1 appel\(s\), 14 %/);
    resetCost();
});
