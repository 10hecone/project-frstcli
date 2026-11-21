"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { state, activateConversation } = require("../src/state");
const { switchModel } = require("../src/core/compact");

function saveState() {
    return {
        model: state.model,
        chatIds: { ...state.chatIds },
        chatId: state.chatId,
        conversationSettings: { ...state.conversationSettings },
 history: state.history,
        contextUsagePercent: state.contextUsagePercent,
 compactSummary: state.compactSummary
    };
}

/** Conversation chat en cours avec le modèle 1. */
function prepare() {
    state.model = 1;
    state.chatIds.chat = "chat-old";
    state.chatId = "chat-old";
    state.conversationSettings.chat = { model: 1 };
    state.compactSummary = null;
    state.contextUsagePercent = 50;
    state.history = [{ role: "user", content: "ancienne demande" }];
}

test("switchModel : le modèle change, la conversation reste la même", { concurrency: false }, () => {
    const saved = saveState();
    try {
 prepare();

 assert.deepEqual(switchModel({ id: 2, name: "autre" }), { changed: true });

        assert.equal(state.model, 2);
        assert.equal(state.chatIds.chat, "chat-old");
        assert.equal(state.history.length, 1);
        assert.equal(state.compactSummary, null);
        assert.equal(state.contextUsagePercent, null);

 // Le modèle n'est pas remis à l'ancien par la réactivation de la conversation.
        activateConversation();
        assert.equal(state.model, 2);
 assert.equal(state.chatId, "chat-old");
    } finally {
        Object.assign(state, saved);
    }
});

test("switchModel : même modèle, rien ne change", { concurrency: false }, () => {
    const saved = saveState();
    try {
        prepare();

        assert.deepEqual(switchModel({ id: 1, name: "même" }), { changed: false });

        assert.equal(state.chatIds.chat, "chat-old");
        assert.equal(state.contextUsagePercent, 50);
    } finally {
        Object.assign(state, saved);
    }
});
