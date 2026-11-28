"use strict";

/**
 * Preload : seule passerelle entre la page (React) et le processus principal.
 * Expose window.frst, une API minimale et typée par usage (pas d'ipcRenderer brut).
 *
 * Construit par scripts/build-gui.js vers dist/gui/preload.js : le bac à sable
 * d'Electron n'autorise pas les require relatifs, d'où le bundle.
 */

const { contextBridge, ipcRenderer } = require("electron");
const { CHANNELS } = require("../src/gui/channels");

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);
const ids = (list) => (Array.isArray(list) ? list.map((id) => String(id ?? "")).filter(Boolean) : []);

/** Préférences à enregistrer : seulement des valeurs simples (texte, nombre, booléen, null). */
function cleanPatch(patch) {
    const out = {};
    if (!patch || typeof patch !== "object") return out;
    for (const [key, value] of Object.entries(patch)) {
        if (value === null || ["string", "number", "boolean"].includes(typeof value)) out[String(key)] = value;
    }
    return out;
}

contextBridge.exposeInMainWorld("frst", {
    // ---- Session ----
    start: () => invoke(CHANNELS.START),
    snapshot: () => invoke(CHANNELS.SNAPSHOT),
    submit: (text, files) => invoke(CHANNELS.SUBMIT, String(text ?? ""), ids(files)),
    answer: (id, value) => invoke(CHANNELS.ANSWER, Number(id), String(value ?? "")),
    interrupt: () => invoke(CHANNELS.INTERRUPT),

    // ---- Barre latérale et barre de chat ----
    info: () => invoke(CHANNELS.INFO),
    listChats: (options = {}) =>
        invoke(CHANNELS.CHATS, {
            projectId: options.projectId ? String(options.projectId) : null,
            cursor: options.cursor ? String(options.cursor) : null,
            query: String(options.query ?? "")
        }),
    openChat: (id) => invoke(CHANNELS.OPEN_CHAT, String(id ?? "")),
    newThread: () => invoke(CHANNELS.NEW_THREAD),
    listProjects: () => invoke(CHANNELS.PROJECTS),
    selectProject: (id) => invoke(CHANNELS.SELECT_PROJECT, id ? String(id) : null),
    usage: () => invoke(CHANNELS.USAGE),
    listSkills: () => invoke(CHANNELS.SKILLS),
    toggleSkill: (id, enabled, shared) =>
        invoke(CHANNELS.TOGGLE_SKILL, String(id ?? ""), Boolean(enabled), Boolean(shared)),
    pickSkill: () => invoke(CHANNELS.SKILL_PICK),
    installSkill: (token) => invoke(CHANNELS.SKILL_INSTALL, String(token ?? "")),
    cancelSkill: (token) => invoke(CHANNELS.SKILL_CANCEL, String(token ?? "")),
    setModel: (id) => invoke(CHANNELS.SET_MODEL, Number(id)),
    pickFiles: () => invoke(CHANNELS.PICK_FILES),
    pasteImage: (data, mime) => invoke(CHANNELS.PASTE_IMAGE, data, String(mime ?? "")),

    // ---- Dossiers et mode de permission ----
    pickFolder: () => invoke(CHANNELS.PICK_FOLDER),
    openFolder: (path) => invoke(CHANNELS.OPEN_FOLDER, String(path ?? "")),
    closeFolder: () => invoke(CHANNELS.CLOSE_FOLDER),
    recentFolders: () => invoke(CHANNELS.RECENT_FOLDERS),
    trustFolder: (path) => invoke(CHANNELS.TRUST_FOLDER, String(path ?? "")),
    folderSessions: (path) => invoke(CHANNELS.FOLDER_SESSIONS, String(path ?? "")),
    relocateFolder: (path) => invoke(CHANNELS.RELOCATE_FOLDER, String(path ?? "")),
    removeFolder: (path) => invoke(CHANNELS.REMOVE_FOLDER, String(path ?? "")),
    setPermissionMode: (mode) => invoke(CHANNELS.SET_PERMISSION_MODE, String(mode ?? "")),

    // ---- Résultat des actions, intégration à la fenêtre ----
    platform: process.platform,
    listChanges: () => invoke(CHANNELS.CHANGES),
    undoChange: (id) => invoke(CHANNELS.UNDO_CHANGE, String(id ?? "")),
    undoTurn: (turn) =>
        invoke(CHANNELS.UNDO_TURN, { count: Number(turn?.count) || 0, lastAt: String(turn?.lastAt ?? "") }),
    openPath: (path) => invoke(CHANNELS.OPEN_PATH, String(path ?? "")),

    // ---- Panneau MCP (lister, activer, connecter ; ni ajout, ni lecture de config, ni appel d'outil) ----
    listMcp: () => invoke(CHANNELS.MCP_LIST),
    setMcpEnabled: (name, enabled) => invoke(CHANNELS.MCP_SET_ENABLED, String(name ?? ""), enabled === true),
    connectMcp: (name) => invoke(CHANNELS.MCP_CONNECT, String(name ?? "")),
    loginMcp: (name) => invoke(CHANNELS.MCP_LOGIN, String(name ?? "")),

    // ---- Panneau Paramètres (préférences validées par le processus principal) ----
    getSettings: () => invoke(CHANNELS.SETTINGS_GET),
    saveSettings: (patch) => invoke(CHANNELS.SETTINGS_SAVE, cleanPatch(patch)),
    openSettingsFile: () => invoke(CHANNELS.SETTINGS_OPEN_FILE),
    attention: (payload) =>
        invoke(CHANNELS.ATTENTION, {
            kind: String(payload?.kind ?? ""),
            title: String(payload?.title ?? ""),
            body: String(payload?.body ?? "")
        }),
    zoom: (action) => invoke(CHANNELS.ZOOM, String(action ?? "")),
    setAppearance: (options) =>
        invoke(CHANNELS.APPEARANCE, {
            theme: options?.theme === "light" ? "light" : "dark",
            transparency: options?.transparency !== false
        }),

    /** Abonnement aux dossiers demandés hors de la fenêtre (ligne de commande, seconde instance). */
    onFolderRequested(listener) {
        if (typeof listener !== "function") return () => {};
        const handler = (_event, dir) => listener(String(dir ?? ""));
        ipcRenderer.on(CHANNELS.FOLDER_REQUESTED, handler);
        return () => ipcRenderer.removeListener(CHANNELS.FOLDER_REQUESTED, handler);
    },

    /** Abonnement aux changements de zoom (raccourcis clavier gérés par le processus principal). */
    onZoomChanged(listener) {
        if (typeof listener !== "function") return () => {};
        const handler = (_event, factor) => listener(Number(factor) || 1);
        ipcRenderer.on(CHANNELS.ZOOM_CHANGED, handler);
        return () => ipcRenderer.removeListener(CHANNELS.ZOOM_CHANGED, handler);
    },

    /** Abonnement aux actions du store ; renvoie la fonction de désabonnement. */
    onAction(listener) {
        if (typeof listener !== "function") return () => {};
        const handler = (_event, message) => listener(message);
        ipcRenderer.on(CHANNELS.ACTION, handler);
        return () => ipcRenderer.removeListener(CHANNELS.ACTION, handler);
    }
});
