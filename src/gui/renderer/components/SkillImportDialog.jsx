import React, { useEffect, useRef } from "react";

/** Taille lisible : octets → o / Ko / Mo. */
function formatBytes(bytes) {
    if (!Number.isFinite(bytes)) return "";
    if (bytes < 1024) return `${bytes} o`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

/**
 * Fenêtre d'aperçu d'un skill importé (.skill ou .md) : nom, description, fichiers de
 * l'archive et extrait lisible de SKILL.md, avant publication sur France Student.
 * `state` = { phase, preview, error, published } venant de useWorkspace.
 */
export function SkillImportDialog({ state, onPublish, onClose }) {
    const phase = state?.phase || "idle";
    const visible = phase === "ready" || phase === "publishing" || phase === "done";
    const firstButton = useRef(null);

    useEffect(() => {
        if (visible) firstButton.current?.focus();
    }, [visible]);

    if (!visible) return null;

    const publishing = phase === "publishing";
    const done = phase === "done";
    const preview = state.preview || {};
    const files = Array.isArray(preview.files) ? preview.files : [];
    const notes = Array.isArray(preview.notes) ? preview.notes : [];
    const kindLabel = preview.kind === "skill" ? ".skill (archive)" : ".md";
    const details = `${kindLabel} · ${preview.fileName || ""} · ${formatBytes(preview.totalBytes)}`;
    const publishedName = state.published || preview.name || "sans nom";

    function onKeyDown(event) {
        // Pas d'annulation pendant l'envoi : la publication est déjà partie.
        if (event.key === "Escape" && !publishing) onClose();
    }

    return (
        <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="skill-import-title" onKeyDown={onKeyDown}>
            <div className="dialog skill-import">
                <p className="question" id="skill-import-title">
                    {done ? "Skill publié" : "Importer un skill"}
                </p>
                {done ? (
                    <p className="dialog-note" role="status">
                        {`Le skill « ${publishedName} » est publié sur France Student.`}
                    </p>
                ) : (
                    <>
                        <code className="prefix">{preview.name || preview.fileName}</code>
                        <p className="dialog-note">{details}</p>
                        {preview.description ? <p className="dialog-note">{preview.description}</p> : null}
                        {notes.length > 0 ? (
                            <ul className="skill-notes">
                                {notes.map((note) => (
                                    <li key={note}>{note}</li>
                                ))}
                            </ul>
                        ) : null}
                        {files.length > 0 ? (
                            <ul className="skill-files" aria-label="Fichiers du skill">
                                {files.map((file) => (
                                    <li key={file.path}>
                                        <span>{file.path}</span>
                                        <span>{formatBytes(file.bytes)}</span>
                                    </li>
                                ))}
                            </ul>
                        ) : null}
                        {preview.body ? (
                            <pre className="skill-body" tabIndex={0} aria-label="Contenu de SKILL.md">
                                {preview.bodyTruncated ? `${preview.body}\n… (extrait)` : preview.body}
                            </pre>
                        ) : null}
                    </>
                )}
                {state.error ? (
                    <p className="panel-error" role="alert">
                        {state.error}
                    </p>
                ) : null}
                <div className="actions">
                    {done ? (
                        <button type="button" ref={firstButton} onClick={onClose}>
                            Fermer
                        </button>
                    ) : (
                        <>
                            <button type="button" className="secondary" ref={firstButton} disabled={publishing} onClick={onClose}>
                                Annuler
                            </button>
                            <button type="button" disabled={publishing} onClick={onPublish}>
                                {publishing ? "Publication…" : "Publier sur France Student"}
                            </button>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
