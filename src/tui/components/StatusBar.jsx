import { Box, Text, useStdout } from "ink";
import { useTerminalColumns, usableWidth } from "./LiveMessage.jsx";

/** Nom du projet : dernier segment du chemin du workspace. */
export function projectName(workspace) {
    if (!workspace) return null;
    const parts = String(workspace).split(/[\\/]+/).filter(Boolean);
    return parts.length ? parts[parts.length - 1] : String(workspace);
}

/** Nombre lisible : 950, 1,2 k, 3,4 M. */
export function formatCount(value) {
    const n = Math.max(0, Math.round(Number(value) || 0));
    if (n < 1000) return String(n);
    if (n < 1_000_000) return `${(n / 1000).toFixed(1).replace(".", ",")} k`;
    return `${(n / 1_000_000).toFixed(1).replace(".", ",")} M`;
}

/**
 * Tokens de la session d'après api.usage : valeurs réelles si l'API en a fourni,
 * sinon estimation à partir des caractères envoyés (préfixe≈).
 */
export function sessionTokens(usage) {
    if (!usage || !usage.requests) return null;
    if (usage.reported > 0) {
        return { count: (usage.inputTokens || 0) + (usage.outputTokens || 0), estimated: false };
    }
    return { count: Math.round((usage.chars || 0) / 3.5), estimated: true };
}

/** Pourcentage de contexte valide (0 à 100, arrondi), ou null s'il est inconnu. */
export function contextPercent(value) {
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
    return Math.min(100, Math.max(0, Math.round(value)));
}

/** Couleur selon le seuil : neutre sous 60 %, jaune de 60 à 80 %, rouge au-delà. */
export function contextColor(percent) {
    if (percent === null || percent === undefined) return null;
    if (percent > 80) return "red";
    if (percent >= 60) return "yellow";
    return null;
}

/**
 * Barre d'état : mode de permission, modèle, projet, jobs actifs,
 * tokens de la session, contexte utilisé et branche git (si connue). Composant pur.
 */
export function StatusBar({
    mode = null,
    model = null,
    workspace = null,
    jobs = 0,
    rojo = null,
    usage = null,
    context = null,
    branch = null,
    modeHint = false,
    modelHint = false,
    color = true
}) {
    // Hooks avant tout retour anticipé : largeur fixe (colonnes - 1), suivie au redimensionnement.
    const { stdout } = useStdout();
    const width = usableWidth(useTerminalColumns(stdout));

    const parts = [];
    // modeHint : rappelle le raccourci qui change de mode (seulement si la saisie le gère).
    if (mode) parts.push({ key: "mode", text: modeHint ? `${mode} (Shift+Tab)` : mode, color: "cyan" });
    if (model) parts.push({ key: "model", text: modelHint ? `${model} (Alt+P)` : String(model) });
    const project = projectName(workspace);
    if (project) parts.push({ key: "project", text: project });
    if (branch) parts.push({ key: "branch", text: `⎇ ${branch}` });
    const activeJobs = Math.max(0, Number(jobs) || 0);
    if (activeJobs > 0) parts.push({ key: "jobs", text: `${activeJobs} job${activeJobs > 1 ? "s" : ""}`, color: "magenta" });
    if (rojo) parts.push({ key: "rojo", text: `Rojo : ${rojo}`, color: rojo === "connecté" ? "green" : "yellow" });
    const tokens = sessionTokens(usage);
    if (tokens) parts.push({ key: "tokens", text: `${tokens.estimated ? "≈ " : ""}${formatCount(tokens.count)} tokens` });
    const ctx = contextPercent(context);
    if (ctx !== null) parts.push({ key: "context", text: `ctx ${ctx} %`, color: contextColor(ctx) || undefined });

    if (parts.length === 0) return null;

    // Une seule ligne, tronquée si la fenêtre est trop étroite (pas de repli sur plusieurs lignes).
    return (
        <Box width={width}>
            <Text wrap="truncate-end">
                {parts.map((part, index) => (
                    <Text key={part.key} dimColor={color && !part.color} color={color && part.color ? part.color : undefined}>
                        {`${index > 0 ? " · " : ""}${part.text}`}
                    </Text>
                ))}
            </Text>
        </Box>
    );
}

export default StatusBar;
