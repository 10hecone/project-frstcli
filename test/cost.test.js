"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { recordTools, recordMessage, describeCost, resetCost, checkBudget } = require("../src/core/cost");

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

test("budget de session : un seul avertissement par seuil, 0 = sans limite", () => {
    resetCost();
    assert.equal(checkBudget({ requests: 99, chars: 10 }, { requests: 0, chars: 0 }), null);
    assert.equal(checkBudget({ requests: 4, chars: 10 }, { requests: 5, chars: 1000 }), null);
    assert.match(checkBudget({ requests: 5, chars: 10 }, { requests: 5, chars: 1000 }), /5 requêtes \(seuil 5\)/);
    assert.equal(checkBudget({ requests: 6, chars: 10 }, { requests: 5, chars: 1000 }), null);
    const chars = checkBudget({ requests: 6, chars: 2000 }, { requests: 5, chars: 1000 });
    assert.match(chars, /caractères envoyés/);
    assert.ok(!chars.includes("requêtes"));
    resetCost();
    assert.ok(checkBudget({ requests: 6, chars: 0 }, { requests: 5, chars: 0 }));
    resetCost();
});
