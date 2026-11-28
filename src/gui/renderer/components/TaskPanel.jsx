const TODO_SYMBOLS = { pending: "○", in_progress: "◐", done: "●" };

/** Liste de tâches (commande todo), au-dessus de la saisie. */
export function TaskPanel({ todos = [] }) {
    const showTodos = todos.length > 0 && todos.some((todo) => todo && todo.status !== "done");
    if (!showTodos) return null;

    const done = todos.filter((todo) => todo && todo.status === "done").length;

    return (
        <aside className="tasks">
            {showTodos ? (
                <section>
                    <h3>
                        Tâches{" "}
                        <span className="muted">
                            {done}/{todos.length}
                        </span>
                    </h3>
                    <ul>
                        {todos.map((todo, index) => (
                            <li key={index} className={`todo ${todo.status || "pending"}`}>
                                <span aria-hidden="true">{TODO_SYMBOLS[todo.status] || TODO_SYMBOLS.pending}</span>{" "}
                                {String(todo.content ?? "")}
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null}
        </aside>
    );
}
