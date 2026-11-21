"use strict";

/**
 * Vide le menu des tâches (liste todo et sous-agents) : état du cœur + affichage.
 * Appelé quand la conversation change (nouveau thread, autre chat, autre dossier)
 * ou quand une demande est interrompue : sinon l'ancienne liste resterait affichée.
 */
function clearTasks(backend, stateModule = null) {
    const { state } = stateModule || require("../state");
    state.todos = [];
    const store = backend && backend.store;
    if (!store || typeof store.dispatch !== "function") return;
    store.dispatch({ type: "todos", todos: [] });
    store.dispatch({ type: "subagents", subagents: [] });
}

module.exports = { clearTasks };
