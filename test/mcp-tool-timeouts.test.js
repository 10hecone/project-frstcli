"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { validateServer } = require("../src/mcp/config");
const { toolTimeout } = require("../src/mcp/call");

test("toolTimeouts : délais valides gardés, les autres signalés", () => {
    const { server, warnings } = validateServer({
        command: "studio-mcp",
        toolTimeouts: { run_test: 300000, trop_court: 10 }
    });
    assert.deepEqual(server.toolTimeouts, { run_test: 300000 });
    assert.equal(warnings.length, 1);
});

test("toolTimeouts : délai de l'outil appelé, plafonné à 10 min", () => {
    const connection = { server: { toolTimeouts: { run_test: 900000 } } };
    assert.equal(toolTimeout(connection, "run_test"), 600000);
    assert.equal(toolTimeout(connection, "autre"), undefined);
    assert.equal(toolTimeout({}, "run_test"), undefined);
});
