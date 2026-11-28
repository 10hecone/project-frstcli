"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { explainErrorCode, describeErrorCode, codeFromBody } = require("../src/api/error-codes");

test("codes d'erreur : message et action pour les codes stables", () => {
    for (const code of ["CHAT_LOCKED", "UPSTREAM_TIMEOUT", "STREAM_LEASE_LOST", "GENERATION_INTERRUPTED"]) {
        const known = describeErrorCode(code);
        assert.ok(known && known.message && known.action, code);
    }
    const error = Object.assign(new Error("Erreur du flux : {\"code\":\"GENERATION_INTERRUPTED\"}"), { code: "GENERATION_INTERRUPTED" });
    explainErrorCode(error);
    assert.match(error.message, /interrompue.*continue.*\[GENERATION_INTERRUPTED\]$/);
    assert.equal(error.rawMessage, "Erreur du flux : {\"code\":\"GENERATION_INTERRUPTED\"}");
    const once = error.message;
    explainErrorCode(error);
    assert.equal(error.message, once);
});

test("codes d'erreur : code inconnu ou absent inchangé, lecture du corps JSON", () => {
    const error = Object.assign(new Error("x"), { code: "AUTRE" });
    assert.equal(explainErrorCode(error).message, "x");
    assert.equal(codeFromBody("{\"error\":{\"code\":\"CHAT_LOCKED\"}}"), "CHAT_LOCKED");
    assert.equal(codeFromBody("{\"code\":\"UPSTREAM_TIMEOUT\"}"), "UPSTREAM_TIMEOUT");
    assert.equal(codeFromBody("pas du json"), null);
});
