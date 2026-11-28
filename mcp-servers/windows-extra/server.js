#!/usr/bin/env node
"use strict";

/*
 * Serveur MCP « windows-extra » : complète windows-mcp sous Windows.
 * Outils : WindowList, WindowFocus, WindowCapture, ClipboardFiles, PasteToWindow, DiscordOpenConversation, ElevatedPowerShell.
 * Chaque appel lance win-helper.ps1 (PowerShell 5.1 en STA, obligatoire pour le presse-papiers),
 * avec la requête JSON encodée en base64 pour éviter tout problème d'échappement ou d'accents.
 * La saisie simulée (SendInput) est marquée « injectée » : elle ne déclenche pas CONTROL_PREEMPTED de windows-mcp.
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const { Server } = require("@modelcontextprotocol/sdk/server/index.js");
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");
const { ListToolsRequestSchema, CallToolRequestSchema } = require("@modelcontextprotocol/sdk/types.js");
const { runElevated, elevatedTimeout, DEFAULT_TIMEOUT_S, MAX_TIMEOUT_S } = require("./elevated");

const HELPER = path.join(__dirname, "win-helper.ps1");
const HELPER_TIMEOUT_MS = 45_000;
const CAPTURE_DIR = process.env.WINDOWS_EXTRA_CAPTURE_DIR || path.join(os.homedir(), "Pictures", "Captures-IA");
const IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".gif", ".bmp", ".webp"]);

// Désignation d'une fenêtre, commune à plusieurs outils.
const TARGET = {
    hwnd: { type: "integer", description: "Identifiant de fenêtre donné par WindowList (le plus fiable)." },
    title: { type: "string", description: "Partie du titre (insensible à la casse)." },
    process: { type: "string", description: "Nom du processus, ex. RobloxStudioBeta, RobloxPlayerBeta, Discord." }
};

const tools = [
    {
        name: "WindowList",
        description: "Liste les fenêtres visibles : hwnd, processus, pid, état (normal, minimized, maximized), position, taille, premier plan. À appeler avant WindowFocus ou WindowCapture pour obtenir un hwnd sûr.",
        inputSchema: { type: "object", properties: { filter: { type: "string", description: "Filtre sur le titre ou le processus." } } },
        annotations: { readOnlyHint: true }
    },
    {
        name: "WindowFocus",
        description: "Met une fenêtre au premier plan (restaure si réduite) et vérifie que c'est bien elle qui est active. Plus fiable que App en mode switch.",
        inputSchema: { type: "object", properties: { ...TARGET } },
        annotations: { readOnlyHint: false, destructiveHint: false }
    },
    {
        name: "WindowCapture",
        description: "Capture une fenêtre précise (pas tout l'écran) même si elle bouge ou est derrière une autre, enregistre un PNG et renvoie un aperçu. method=auto essaie PrintWindow puis, si l'image est noire (rendu DirectX), passe la fenêtre au premier plan et copie l'écran. client_area=true retire la barre de titre.",
        inputSchema: {
            type: "object",
            properties: {
                ...TARGET,
                path: { type: "string", description: `Chemin absolu du PNG. Par défaut : ${CAPTURE_DIR}\\<processus>-<date>.png` },
                method: { type: "string", enum: ["auto", "printwindow", "screen"], default: "auto" },
                client_area: { type: "boolean", default: false },
                include_image: { type: "boolean", default: true, description: "Joindre un aperçu JPEG au résultat." },
                max_preview_width: { type: "integer", default: 1280 }
            }
        },
        annotations: { readOnlyHint: false, destructiveHint: false }
    },
    {
        name: "ClipboardFiles",
        description: "Presse-papiers au-delà du texte. mode=set_files : copie des fichiers (comme Ctrl+C dans l'Explorateur, Ctrl+V les colle en pièces jointes). mode=set_image : copie une image (bitmap + PNG). mode=get : fichiers copiés, texte, et image enregistrée dans save_path si présente.",
        inputSchema: {
            type: "object",
            properties: {
                mode: { type: "string", enum: ["set_files", "set_image", "get"] },
                paths: { type: "array", items: { type: "string" }, description: "Chemins absolus (set_files)." },
                path: { type: "string", description: "Image à copier (set_image)." },
                save_path: { type: "string", description: "Où enregistrer l'image du presse-papiers (get)." }
            },
            required: ["mode"]
        },
        annotations: { readOnlyHint: false, destructiveHint: false }
    },
    {
        name: "PasteToWindow",
        description: "Envoie des fichiers à une application sans passer par la boîte de dialogue : copie dans le presse-papiers, met la fenêtre au premier plan, colle (Ctrl+V). Discord affiche alors la pièce jointe prête à partir. press_enter=true l'envoie : seulement si l'utilisateur a demandé l'envoi.",
        inputSchema: {
            type: "object",
            properties: {
                ...TARGET,
                paths: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 10, description: "Chemins absolus des fichiers." },
                as: { type: "string", enum: ["files", "image"], default: "files", description: "files : pièce jointe (nom conservé) ; image : image collée (un seul fichier)." },
                press_enter: { type: "boolean", default: false },
                wait_ms: { type: "integer", default: 1200, description: "Attente après le collage (chargement de la pièce jointe)." }
            },
            required: ["paths"]
        },
        annotations: { readOnlyHint: false, destructiveHint: true }
    },
    {
        name: "DiscordOpenConversation",
        description: "Ouvre une conversation dans Discord (application de bureau) avec le sélecteur rapide Ctrl+K : nom d'utilisateur, d'ami ou de salon. Vérifie ensuite le titre de la fenêtre renvoyé.",
        inputSchema: { type: "object", properties: { name: { type: "string", minLength: 1, maxLength: 100 } }, required: ["name"] },
        annotations: { readOnlyHint: false, destructiveHint: false }
    },
    {
        name: "ElevatedPowerShell",
        description: "Lance une commande PowerShell 5.1 en administrateur. L'utilisateur doit accepter la fenêtre UAC à chaque appel (l'IA ne peut pas la valider). Renvoie le code de sortie et la sortie complète (erreurs comprises). Pour une commande sans droits administrateur, utilise l'outil PowerShell de windows-mcp.",
        inputSchema: {
            type: "object",
            properties: {
                command: { type: "string", minLength: 1, maxLength: 20_000, description: "Script PowerShell à exécuter." },
                timeout: { type: "integer", minimum: 1, maximum: MAX_TIMEOUT_S, description: `Attente maximale en secondes, UAC comprise (défaut ${DEFAULT_TIMEOUT_S}).` }
            },
            required: ["command"]
        },
        annotations: { readOnlyHint: false, destructiveHint: true }
    }
];

class ToolInputError extends Error {}

function runHelper(request, signal) {
    return new Promise((resolve, reject) => {
        const payload = Buffer.from(JSON.stringify(request), "utf8").toString("base64");
        const child = spawn(
            "powershell.exe",
            ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-File", HELPER, payload],
            { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] }
        );
        let out = "";
        let err = "";
        child.stdout.on("data", chunk => { out += chunk.toString("utf8"); });
        child.stderr.on("data", chunk => { err = (err + chunk.toString("utf8")).slice(-4000); });

        const timer = setTimeout(() => {
            child.kill();
            reject(new Error(`PowerShell n'a pas répondu en ${HELPER_TIMEOUT_MS / 1000} s`));
        }, HELPER_TIMEOUT_MS);
        const onAbort = () => {
            child.kill();
            reject(new Error("appel annulé"));
        };
        if (signal) signal.addEventListener("abort", onAbort, { once: true });

        child.on("error", error => {
            clearTimeout(timer);
            reject(error);
        });
        child.on("close", () => {
            clearTimeout(timer);
            if (signal) signal.removeEventListener("abort", onAbort);
            const text = out.trim();
            let result;
            try {
                result = JSON.parse(text.slice(text.indexOf("{")));
            } catch {
                reject(new Error(`réponse illisible de PowerShell : ${(err || text).trim().slice(0, 500)}`));
                return;
            }
            if (!result.ok) reject(new Error(result.error || "échec sans message"));
            else resolve(result);
        });
    });
}

function target(args) {
    const out = {};
    if (Number.isInteger(args.hwnd) && args.hwnd !== 0) out.hwnd = args.hwnd;
    if (typeof args.title === "string" && args.title.trim()) out.title = args.title.trim();
    if (typeof args.process === "string" && args.process.trim()) out.process = args.process.trim();
    if (!Object.keys(out).length) throw new ToolInputError("indique la fenêtre : hwnd (voir WindowList), title ou process");
    return out;
}

function absoluteFile(value, label) {
    if (typeof value !== "string" || !path.isAbsolute(value)) throw new ToolInputError(`${label} : chemin absolu attendu (${value})`);
    const resolved = path.resolve(value);
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) throw new ToolInputError(`${label} : fichier introuvable (${resolved})`);
    return resolved;
}

function outputPath(value, fallbackName) {
    let file = value;
    if (file === undefined || file === "") file = path.join(CAPTURE_DIR, fallbackName);
    if (typeof file !== "string" || !path.isAbsolute(file)) throw new ToolInputError(`chemin absolu attendu (${file})`);
    if (path.extname(file).toLowerCase() !== ".png") file += ".png";
    fs.mkdirSync(path.dirname(file), { recursive: true });
    return path.resolve(file);
}

function stamp() {
    const d = new Date();
    const p = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function describeWindow(w) {
    const front = w.foreground ? " | premier plan" : "";
    return `hwnd=${w.hwnd} | ${w.process || "?"} (pid ${w.pid}) | ${w.state} | ${w.width}x${w.height} à (${w.x}, ${w.y})${front} | ${w.title}`;
}

const text = value => ({ content: [{ type: "text", text: value }] });

const handlers = {
    async WindowList(args, signal) {
        const request = { action: "list" };
        if (typeof args.filter === "string" && args.filter.trim()) request.filter = args.filter.trim();
        const { windows } = await runHelper(request, signal);
        const list = Array.isArray(windows) ? windows : windows ? [windows] : [];
        if (!list.length) return text("Aucune fenêtre visible ne correspond.");
        return text(`${list.length} fenêtre(s) :\n${list.map(describeWindow).join("\n")}`);
    },

    async WindowFocus(args, signal) {
        const result = await runHelper({ action: "focus", ...target(args) }, signal);
        if (!result.focused) {
            return { isError: true, content: [{ type: "text", text: `La fenêtre n'a pas pu passer au premier plan. Fenêtre active : « ${result.foreground} ».` }] };
        }
        return text(`Au premier plan : ${describeWindow(result.window)}`);
    },

    async WindowCapture(args, signal) {
        const method = ["auto", "printwindow", "screen"].includes(args.method) ? args.method : "auto";
        const includeImage = args.include_image !== false;
        const maxPreview = Number.isInteger(args.max_preview_width) && args.max_preview_width >= 200 ? Math.min(args.max_preview_width, 2560) : 1280;
        const who = target(args);
        const name = `${String(who.process || who.title || "fenetre").replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 40)}-${stamp()}.png`;
        const file = outputPath(args.path, name);
        const { window, capture } = await runHelper({
            action: "capture",
            ...who,
            method,
            client_area: args.client_area === true,
            path: file,
            max_preview_width: maxPreview,
            include_image: includeImage
        }, signal);
        const content = [{
            type: "text",
            text: `Capture enregistrée : ${capture.path} (${capture.width}x${capture.height}, méthode ${capture.method})\nFenêtre : ${describeWindow(window)}`
        }];
        if (includeImage && capture.preview) content.push({ type: "image", mimeType: "image/jpeg", data: capture.preview });
        return { content };
    },

    async ClipboardFiles(args, signal) {
        switch (args.mode) {
            case "set_files": {
                if (!Array.isArray(args.paths) || !args.paths.length) throw new ToolInputError("paths : au moins un fichier");
                const paths = args.paths.map((p, i) => absoluteFile(p, `paths[${i}]`));
                await runHelper({ action: "clipboard", mode: "set_files", paths }, signal);
                return text(`${paths.length} fichier(s) copié(s) dans le presse-papiers : Ctrl+V les colle en pièces jointes.`);
            }
            case "set_image": {
                const file = absoluteFile(args.path, "path");
                if (!IMAGE_EXT.has(path.extname(file).toLowerCase())) throw new ToolInputError("path : image attendue (png, jpg, gif, bmp, webp)");
                await runHelper({ action: "clipboard", mode: "set_image", path: file }, signal);
                return text(`Image copiée dans le presse-papiers : ${file}`);
            }
            case "get": {
                const request = { action: "clipboard", mode: "get" };
                if (args.save_path) request.save_path = outputPath(args.save_path, "");
                const result = await runHelper(request, signal);
                const files = Array.isArray(result.files) ? result.files : result.files ? [result.files] : [];
                const lines = [
                    `Fichiers : ${files.length ? files.join(" ; ") : "aucun"}`,
                    `Image : ${result.image_saved ? `enregistrée dans ${request.save_path}` : request.save_path ? "aucune" : "non demandée (save_path)"}`,
                    `Texte : ${result.text ? JSON.stringify(result.text) : "aucun"}`
                ];
                return text(lines.join("\n"));
            }
            default:
                throw new ToolInputError("mode : set_files, set_image ou get");
        }
    },

    async PasteToWindow(args, signal) {
        if (!Array.isArray(args.paths) || !args.paths.length || args.paths.length > 10) throw new ToolInputError("paths : de 1 à 10 fichiers");
        const paths = args.paths.map((p, i) => absoluteFile(p, `paths[${i}]`));
        const as = args.as === "image" ? "image" : "files";
        if (as === "image" && (paths.length !== 1 || !IMAGE_EXT.has(path.extname(paths[0]).toLowerCase()))) {
            throw new ToolInputError("as=image : une seule image (png, jpg, gif, bmp, webp)");
        }
        const waitMs = Number.isInteger(args.wait_ms) ? Math.min(Math.max(args.wait_ms, 200), 10_000) : 1200;
        const result = await runHelper({ action: "paste", ...target(args), paths, as, wait_ms: waitMs, press_enter: args.press_enter === true }, signal);
        const done = result.sent ? "collé(s) puis envoyé(s) (Entrée)" : "collé(s), pas encore envoyé(s) : vérifie avec une capture, puis press_enter ou Entrée";
        return text(`${paths.length} fichier(s) ${done}.\nFenêtre : ${describeWindow(result.window)}`);
    },

    async DiscordOpenConversation(args, signal) {
        const name = typeof args.name === "string" ? args.name.trim() : "";
        if (!name || name.length > 100) throw new ToolInputError("name : de 1 à 100 caractères");
        const result = await runHelper({ action: "discord_open", name }, signal);
        return text(`Conversation demandée : « ${name} ». Titre de Discord maintenant : « ${result.window.title} » (vérifie que c'est la bonne personne avant d'envoyer).`);
    },

    async ElevatedPowerShell(args, signal) {
        if (typeof args.command !== "string" || !args.command.trim() || args.command.length > 20_000) {
            throw new ToolInputError("command : script PowerShell de 1 à 20 000 caractères");
        }
        const { code, output } = await runElevated(args.command, elevatedTimeout(args.timeout), signal);
        return { isError: code !== 0, content: [{ type: "text", text: `Code de sortie : ${code} (administrateur)\n${output || "(aucune sortie)"}` }] };
    }
};

const server = new Server({ name: "windows-extra", version: "1.0.0" }, { capabilities: { tools: {} } });

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));

server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    const handler = handlers[request.params.name];
    if (!handler) return { isError: true, content: [{ type: "text", text: `outil inconnu : ${request.params.name}` }] };
    try {
        return await handler(request.params.arguments || {}, extra.signal);
    } catch (error) {
        return { isError: true, content: [{ type: "text", text: `${request.params.name} : ${error.message}` }] };
    }
});

if (process.platform !== "win32") {
    process.stderr.write("windows-extra ne fonctionne que sous Windows\n");
    process.exit(1);
}

server.connect(new StdioServerTransport()).catch(error => {
    process.stderr.write(`windows-extra : ${error.message}\n`);
    process.exit(1);
});
