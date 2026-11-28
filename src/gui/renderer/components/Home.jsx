import { relativeTime } from "../lib/format.js";

/**
 * Écran d'accueil, affiché quand aucun dossier n'est ouvert.
 * - recent : dossiers connus { name, path, branch, lastOpenedAt, sessions, missing } (voir src/gui/folders.js) ;
 * - onPick() ouvre le sélecteur natif, onOpen(path) rouvre un dossier récent ;
 * - onRelocate(path) choisit un nouvel emplacement (dossier déplacé : ses sessions suivent) ;
 * - onRemove(path) retire le dossier de la liste (après confirmation, aucun fichier supprimé) ;
 * - onContinue() poursuit sans dossier (aucun outil de fichier ne sera utilisable).
 * error : dernier refus ou échec d'ouverture, affiché sous le bouton.
 * Un dossier introuvable (déplacé, renommé) s'affiche grisé : un clic propose son nouvel emplacement.
 */
export function Home({ recent = [], error = null, onPick, onOpen, onRelocate, onRemove, onContinue }) {
    return (
        <section className="home" aria-labelledby="home-title">
            <h1 id="home-title">Choisis un dossier de travail</h1>
            <p className="home-hint">L’assistant lit et modifie les fichiers du dossier que tu ouvres, rien d’autre.</p>
            <button type="button" className="home-open" onClick={onPick}>
                Ouvrir un dossier…
            </button>
            {error ? (
                <p className="home-error" role="alert">
                    {error}
                </p>
            ) : null}
            {recent.length > 0 ? (
                <div className="home-recent">
                    <h2>Récents</h2>
                    <ul>
                        {recent.map((folder) => (
                            <li key={folder.path} className={`home-recent-item${folder.missing ? " missing" : ""}`}>
                                <button
                                    type="button"
                                    className="home-folder"
                                    title={folder.missing ? `Introuvable : ${folder.path}` : folder.path}
                                    onClick={() => (folder.missing && onRelocate ? onRelocate(folder.path) : onOpen(folder.path))}
                                >
                                    <span className="home-folder-name">{folder.name}</span>
                                    {folder.missing ? (
                                        <span className="home-folder-missing">introuvable</span>
                                    ) : folder.branch ? (
                                        <span className="home-folder-branch">{folder.branch}</span>
                                    ) : null}
                                    <span className="home-folder-time">{relativeTime(folder.lastOpenedAt)}</span>
                                    <span className="home-folder-path">{folder.path}</span>
                                </button>
                                <div className="home-folder-actions">
                                    {onRelocate ? (
                                        <button
                                            type="button"
                                            className="ghost home-folder-action"
                                            title="Dossier déplacé : choisir son nouvel emplacement (les sessions suivent)"
                                            onClick={() => onRelocate(folder.path)}
                                        >
                                            Changer l’emplacement…
                                        </button>
                                    ) : null}
                                    {onRemove ? (
                                        <button
                                            type="button"
                                            className="ghost home-folder-action danger"
                                            title="Retirer de la liste (aucun fichier supprimé)"
                                            onClick={() => onRemove(folder.path)}
                                        >
                                            Supprimer
                                        </button>
                                    ) : null}
                                </div>
                            </li>
                        ))}
                    </ul>
                </div>
            ) : null}
            <button type="button" className="ghost home-skip" onClick={onContinue}>
                Continuer sans dossier
            </button>
        </section>
    );
}
