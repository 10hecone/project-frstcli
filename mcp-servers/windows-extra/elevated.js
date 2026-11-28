"use strict";

/*
 * PowerShell en administrateur pour windows-extra (outil ElevatedPowerShell).
 * La commande est écrite dans un dossier temporaire, puis lancée avec Start-Process -Verb RunAs :
 * l'utilisateur doit accepter la fenêtre UAC à chaque appel (aucune élévation silencieuse).
 * Le processus élevé n'a pas de console commune avec le nôtre : sa sortie passe par out.txt.
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const DEFAULT_TIMEOUT_S = 90; // sous les 120 s du client MCP : son message d'erreur arrive avant celui du client
const MAX_TIMEOUT_S = 600;
const MAX_OUTPUT_CHARS = 20_000;
const REFUSED = "UAC_REFUSED";

// Exécuté en administrateur : capture toute la sortie (y compris les erreurs) et renvoie le code de sortie.
const WRAPPER = [
    '$out = Join-Path $PSScriptRoot "out.txt"',
    "try {",
    '    & (Join-Path $PSScriptRoot "cmd.ps1") *>&1 | Out-File -LiteralPath $out -Encoding utf8 -Width 4096',
    "    if ($LASTEXITCODE) { exit $LASTEXITCODE }",
    "} catch {",
    '    "$_" | Out-File -LiteralPath $out -Encoding utf8 -Append',
    "    exit 1",
    "}",
    "exit 0"
].join("\r\n");

// Exécuté sans élévation : demande l'UAC, attend la fin, relaie le code de sortie.
const LAUNCHER = [
    '$w = Join-Path $PSScriptRoot "wrapper.ps1"',
    "try {",
    "    $p = Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ErrorAction Stop `",
    "        -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -File \"{0}\"' -f $w)",
    "} catch {",
    `    [Console]::Error.WriteLine("${REFUSED} $_")`,
    "    exit 1223",
    "}",
    "exit $p.ExitCode"
].join("\r\n");

function elevatedTimeout(value) {
    return Number.isInteger(value) && value > 0 ? Math.min(value, MAX_TIMEOUT_S) : DEFAULT_TIMEOUT_S;
}

/** Dossier temporaire avec cmd.ps1 (BOM : PowerShell 5.1 lit sinon les accents en ANSI), wrapper.ps1 et launcher.ps1. */
function prepare(command) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wx-admin-"));
    fs.writeFileSync(path.join(dir, "cmd.ps1"), `\uFEFF${command}`, "utf8");
    fs.writeFileSync(path.join(dir, "wrapper.ps1"), WRAPPER, "utf8");
    fs.writeFileSync(path.join(dir, "launcher.ps1"), LAUNCHER, "utf8");
    return dir;
}

function readOutput(dir) {
    let out = "";
    try {
        out = fs.readFileSync(path.join(dir, "out.txt"), "utf8").replace(/^\uFEFF/, "").trimEnd();
    } catch {
        return "";
    }
    if (out.length <= MAX_OUTPUT_CHARS) return out;
    return `… (${out.length - MAX_OUTPUT_CHARS} caractères omis)\n${out.slice(-MAX_OUTPUT_CHARS)}`;
}

function runElevated(command, timeoutS, signal) {
    const dir = prepare(command);
    const cleanup = () => {
        try {
            fs.rmSync(dir, { recursive: true, force: true });
        } catch {
            // Fichier encore ouvert par le processus élevé : le dossier temporaire reste.
        }
    };
    return new Promise((resolve, reject) => {
        const child = spawn(
            "powershell.exe",
            ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", path.join(dir, "launcher.ps1")],
            { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] }
        );
        let err = "";
        child.stderr.on("data", chunk => { err = (err + chunk.toString("utf8")).slice(-2000); });

        const finish = (settle, value) => {
            clearTimeout(timer);
            if (signal) signal.removeEventListener("abort", onAbort);
            settle(value);
        };
        // Seul le lanceur est arrêté : un processus non élevé ne peut pas tuer le processus administrateur.
        const timer = setTimeout(() => {
            child.kill();
            finish(reject, new Error(`pas de fin en ${timeoutS} s (fenêtre UAC sans réponse, ou commande longue qui peut encore tourner en administrateur)`));
        }, timeoutS * 1000);
        const onAbort = () => {
            child.kill();
            finish(reject, new Error("appel annulé (la commande administrateur peut encore tourner)"));
        };
        if (signal) signal.addEventListener("abort", onAbort, { once: true });

        child.on("error", error => finish(reject, error));
        child.on("close", code => {
            if (err.includes(REFUSED)) finish(reject, new Error("élévation refusée ou annulée dans la fenêtre UAC"));
            else finish(resolve, { code, output: readOutput(dir) });
        });
    }).finally(cleanup);
}

module.exports = { runElevated, elevatedTimeout, prepare, readOutput, DEFAULT_TIMEOUT_S, MAX_TIMEOUT_S };
