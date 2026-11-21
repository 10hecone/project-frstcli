"use strict";

/**
 * Hôte de session de l'interface graphique.
 *
 * Relie le cœur partagé (src/core/session.js) au port d'interface (src/ui-bridge.js)
 * avec le même adaptateur que la TUI, branché sur un store distant. Ce module ne
 * dépend pas d'Electron : `send` suffit, ce qui le rend testable avec node --test.
 *
 * Dépendances injectables (tests) : session, bridge, createBackend, jobs, mcp, memory.
 */

const { createRemoteStore } = require("./remote-store");
const { clearTasks } = require("./tasks");

function errorMessage(error) {
    return error && error.message ? error.message : String(error);
}

function createGuiHost({
    send,
    onExit = null,
    session = null,
    bridge = null,
    createBackend = null,
    jobs = null,
    // Gestionnaire MCP (killAll) : par défaut l'instance partagée de src/mcp/manager.js.
    mcp = null,
    memory = null,
    stateModule = null,
    statusExtra = null,
    refreshContext = undefined,
    // (nombre de modifications) => entrée « turnSummary » ou null : bilan de fin de tour.
    summarizeChanges = null,
    // async () => ids Files v2 à joindre au message (images d'outils MCP) ; ne doit pas lever.
    extraFiles = null
} = {}) {
    const core = session || require("../core/session");
    const port = bridge || require("../ui-bridge");
    const makeBackend = createBackend || require("../tui/adapter").createTuiBackend;
    const { state } = stateModule || require("../state");

    // Contexte via GET /chats/{id}/context (pas en test, sauf injection explicite).
    const loadContext = refreshContext !== undefined
        ? refreshContext
        : session
            ? null
            : () => require("../core/compact").refreshContextUsage();

    const store = createRemoteStore(send);
    const backend = makeBackend(store);
    port.setUiBackend(backend);

    let starting = null;
    let running = false;
    // Vrai quand la demande en cours a été interrompue : le menu des tâches est alors vidé à la fin.
    let interrupted = false;
    let disposed = false;
    // Champs de la barre d'état calculés hors de l'adaptateur (ex. branche git).
    let extra = {};

    function refresh() {
        if (typeof backend.refreshStatus !== "function") return;
        backend.refreshStatus({
            ...extra,
            modelId: state.model,
            chatId: (state.chatIds && state.chatIds.chat) || null,
            project: state.frProject ? state.frProject.name || null : null
        });
    }

    /** Recalcule les champs asynchrones (statusExtra, contexte) puis rafraîchit la barre d'état. */
    async function syncStatus() {
        if (typeof statusExtra === "function") {
            try {
                extra = { ...extra, ...((await statusExtra()) || {}) };
            } catch {
                // Information facultative : la barre d'état reste valable sans elle.
            }
        }
        if (typeof loadContext === "function") {
            try {
                await loadContext();
            } catch {
                // Pourcentage facultatif : la barre d'état garde la dernière valeur.
            }
        }
        if (!disposed) refresh();
    }

    /** Nombre de modifications de fichiers enregistrées depuis l'ouverture du projet. */
    function countChanges() {
        const mem = memory || require("../project/memory");
        return mem && typeof mem.sessionChanges === "function" ? mem.sessionChanges() : 0;
    }

    /** Ajoute au fil le bilan des fichiers modifiés pendant le tour qui vient de finir. */
    async function reportChanges(before) {
        if (typeof summarizeChanges !== "function") return;
        try {
            const changed = countChanges() - before;
            if (changed <= 0) return;
            const summary = await summarizeChanges(changed);
            if (summary && !disposed) store.dispatch({ type: "append", entry: summary });
        } catch {
            // Bilan facultatif : la réponse reste valable sans lui.
        }
    }

    /** Ids Files v2 valides (chaînes non vides, sans doublon, 20 au plus). */
    function cleanFiles(files) {
        if (!Array.isArray(files)) return [];
        const ids = files.map((id) => String(id ?? "").trim()).filter(Boolean);
        return [...new Set(ids)].slice(0, 20);
    }

    /** Démarrage unique : accueil, authentification, restauration de la conversation. */
    function start() {
        if (starting) return starting;
        starting = (async () => {
            backend.banner();
            let result;
            try {
                // Préférences de settings.json (pas en test) : avant la restauration de session.
                if (!session) await require("../core/preferences").applyUserSettings();
                result = await core.bootstrap();
            } catch (error) {
                result = { ok: false, reason: errorMessage(error) };
            }
            if (!result || !result.ok) {
                const reason = (result && result.reason) || "Démarrage impossible.";
                backend.error(reason);
                return { ok: false, reason };
            }
            refresh();
            syncStatus();
            // Liste réelle des agents en arrière-plan, comme la TUI (pas en test).
            if (!session) {
                Promise.resolve()
                    .then(() => require("../api/agents").listAgents())
                    .then(({ source } = {}) => {
                        if (source === "api") refresh();
                    })
                    .catch(() => {});
            }
            return { ok: true };
        })();
        return starting;
    }

    /**
     * Envoie une saisie (message ou commande /...) et diffuse la réponse.
     * files : ids Files v2 joints au message (ignorés pour une commande /...).
     */
    async function submit(raw, files = []) {
        const text = String(raw ?? "");
        const isCommand = text.trim().startsWith("/");
        if (!text.trim()) return { ok: false, reason: "Saisie vide." };
        if (disposed) return { ok: false, reason: "Session fermée." };
        if (running) return { ok: false, reason: "Une demande est déjà en cours." };

        const boot = await start();
        if (!boot.ok) return boot;

        running = true;
        interrupted = false;
        // Images d'un outil MCP au tour précédent : jointes à ce message (jamais à une commande /...).
        let extra = [];
        if (!isCommand && typeof extraFiles === "function") {
            try {
                extra = cleanFiles(await extraFiles());
            } catch {
                // Pièces facultatives : le message part sans elles.
            }
        }
        const attachments = isCommand ? [] : cleanFiles([...cleanFiles(files), ...extra]);
        state.pendingFiles = attachments;
        store.dispatch({
            type: "append",
            entry: attachments.length ? { type: "user", text, files: attachments.length } : { type: "user", text }
        });
        if (extra.length) {
            store.dispatch({ type: "append", entry: { type: "info", text: `Pièces jointes issues d'un outil MCP : ${extra.length}.` } });
        }
        store.dispatch({ type: "status", status: { busy: true } });

        let stream = null;
        const onChatDelta = (delta) => {
            if (!stream) stream = backend.stream();
            stream.write(delta);
        };

        const changesBefore = countChanges();
        let result = null;
        try {
            result = await core.handleInput(text, { onChatDelta });
        } catch (error) {
            backend.error(errorMessage(error));
        } finally {
            if (stream) stream.end();
            store.dispatch({ type: "commandEnd" });
            // Plus aucun sous-agent ne tourne une fois la demande terminée ; après un arrêt,
            // la liste de tâches est abandonnée aussi (sinon le menu resterait affiché).
            if (interrupted) clearTasks(backend, { state });
            else store.dispatch({ type: "subagents", subagents: [] });
            await reportChanges(changesBefore);
            store.dispatch({ type: "status", status: { busy: false } });
            // Jamais renvoyées avec un message suivant, même après une erreur.
            state.pendingFiles = [];
            refresh();
            running = false;
        }
        syncStatus();

        const exit = Boolean(result && result.exit);
        if (exit && typeof onExit === "function") onExit();
        return { ok: true, exit };
    }

    /** Réponse à une confirmation ou à une question (id du prompt en attente). */
    function answer(id, value) {
        return backend.resolvePrompt(Number(id), String(value ?? ""));
    }

    /** Interrompt la tâche en cours. Renvoie true si un gestionnaire a été appelé. */
    function interrupt() {
        if (!running || typeof backend.interrupt !== "function") return false;
        const called = backend.interrupt() === true;
        if (called) interrupted = true;
        return called;
    }

    function snapshot() {
        return store.snapshot();
    }

    /** Fermeture : arrêt des commandes en arrière-plan et des serveurs MCP, mémoire, port d'interface. */
    function dispose() {
        if (disposed) return;
        disposed = true;
        const attempt = (fn) => {
            try {
                fn();
            } catch {
                // Chaque étape est indépendante : une erreur n'empêche pas les suivantes.
            }
        };
        attempt(() => {
            const manager = jobs || require("../tools/command/jobs").manager;
            if (manager && typeof manager.killAll === "function") manager.killAll();
        });
        // Serveurs MCP : sans cet arrêt, les processus stdio survivraient à l'application.
        attempt(() => {
            const servers = mcp || require("../mcp/manager").getManager();
            if (servers && typeof servers.killAll === "function") servers.killAll();
        });
        attempt(() => {
            const mem = memory || require("../project/memory");
            if (mem && typeof mem.close === "function") mem.close();
        });
        attempt(() => port.setUiBackend(null));
    }

    return {
        start,
        submit,
        answer,
        interrupt,
        snapshot,
        dispose,
        refresh,
        syncStatus,
        isRunning: () => running,
        backend,
        store
    };
}

module.exports = { createGuiHost };
