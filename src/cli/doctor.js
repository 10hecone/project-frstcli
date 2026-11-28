"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");

/*
 * /doctor : état de l'environnement, sans rien modifier (hors un fichier témoin supprimé aussitôt).
 * Chaque vérification renvoie { label, status: "ok" | "warn" | "fail", detail }.
 * Les dépendances (lancement d'un programme, API, MCP, shell) sont injectables pour les tests.
 */

const MIN_NODE_MAJOR = 22;
const VERSION_TIMEOUT_MS = 5000;

// [libellé, programme, utile pour] : absent = avertissement, jamais un échec.
const PROGRAMS = [
    ["Git", "git", "branche, diff"],
    ["ripgrep", "rg", "recherche rapide"],
    ["Rojo", "rojo", "projets Roblox"],
    ["selene", "selene", "lint Luau"],
    ["StyLua", "stylua", "format Luau"],
    ["luau-lsp", "luau-lsp", "types Luau"]
];

const firstLine = text => String(text || "").trim().split(/\r?\n/)[0].slice(0, 120);

function checkNode(version = process.versions.node) {
    const major = Number(String(version).split(".")[0]);
    return major >= MIN_NODE_MAJOR
        ? { label: "Node", status: "ok", detail: `v${version}` }
        : { label: "Node", status: "fail", detail: `v${version} (${MIN_NODE_MAJOR} ou plus requis)` };
}

async function checkProgram([label, file, use], { run, cwd }) {
    try {
        const result = await run({ file, args: ["--version"], cwd, timeoutMs: VERSION_TIMEOUT_MS });
        if (result.exit_code === 0) return { label, status: "ok", detail: firstLine(result.output) || "présent" };
        return { label, status: "warn", detail: `${firstLine(result.output) || "absent"} (${use})` };
    } catch (error) {
        return { label, status: "warn", detail: `${error.message} (${use})` };
    }
}

async function checkWrite(root) {
    const probe = path.join(root, `.frst-doctor-${process.pid}.tmp`);
    try {
        await fs.writeFile(probe, "");
        await fs.rm(probe, { force: true });
        return { label: "Écriture", status: "ok", detail: root };
    } catch (error) {
        return { label: "Écriture", status: "fail", detail: `${root} : ${error.code || error.message}` };
    }
}

async function checkShell(root, activeShell) {
    try {
        const shell = await activeShell(root);
        if (shell) return { label: "Shell", status: "ok", detail: `${shell.name} (${shell.file})` };
        return { label: "Shell", status: "warn", detail: "aucun : dossier pas de confiance, shell désactivé ou introuvable (commandes simples seulement)" };
    } catch (error) {
        return { label: "Shell", status: "warn", detail: error.message };
    }
}

async function checkApi(listAgents) {
    const { agents, error } = await listAgents({ refresh: true });
    return error
        ? { label: "API", status: "fail", detail: String(error.message || error).replace(/\s*\n\s*/g, " ") }
        : { label: "API", status: "ok", detail: `connectée, ${agents.length} agent(s)` };
}

async function checkMcp(root, loadServers) {
    try {
        const { servers, warnings } = await loadServers(root);
        const names = servers.map(server => server.name).join(", ");
        const detail = servers.length ? `${servers.length} configuré(s) : ${names} (connexion non testée)` : "aucun serveur configuré";
        if (warnings.length) return { label: "MCP", status: "warn", detail: `${detail} ; ${warnings.join(" ; ")}` };
        return { label: "MCP", status: "ok", detail };
    } catch (error) {
        return { label: "MCP", status: "fail", detail: error.message };
    }
}

/** Toutes les vérifications, dans l'ordre d'affichage. */
async function diagnose(root, deps = {}) {
    const {
        run = require("../tools/command/runner").runProcess,
        activeShell = require("../tools/command/shell").activeShell,
        listAgents = require("../api/agents").listAgents,
        loadServers = require("../mcp/config").loadServers
    } = deps;
    const cwd = root || process.cwd();
    const rows = [checkNode()];
    rows.push(...(await Promise.all(PROGRAMS.map(program => checkProgram(program, { run, cwd })))));
    if (root) rows.push(await checkShell(root, activeShell), await checkWrite(root));
    rows.push(await checkApi(listAgents), await checkMcp(root, loadServers));
    return rows;
}

module.exports = { diagnose, checkNode, PROGRAMS };
