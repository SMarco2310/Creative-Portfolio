import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { friendlyError } from "../../lib/errors";

/**
 * Create, rename/describe, reorder and delete categories. Deleting a category
 * never deletes photos; it only removes them from that category.
 */
export function CategoryManager({ categories, token, notify }) {
  const createCategory = useMutation(api.categories.createCategory);
  const updateCategory = useMutation(api.categories.updateCategory);
  const deleteCategory = useMutation(api.categories.deleteCategory);
  const moveCategory = useMutation(api.categories.moveCategory);

  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState(null); // { id, name, description }
  const [busy, setBusy] = useState(false);

  const run = async (action, success) => {
    setBusy(true);
    try {
      await action();
      if (success) notify(success);
      return true;
    } catch (error) {
      notify(friendlyError(error));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const create = async (event) => {
    event.preventDefault();
    if (!newName.trim()) return;
    if (await run(() => createCategory({ name: newName, token }), `Created "${newName.trim()}".`)) {
      setNewName("");
    }
  };

  const save = async () => {
    const ok = await run(
      () =>
        updateCategory({
          id: editing.id,
          name: editing.name,
          description: editing.description,
          token,
        }),
      "Category saved.",
    );
    if (ok) setEditing(null);
  };

  const remove = (category) => {
    const message =
      `Delete the category "${category.name}"?\n\n` +
      `Its ${category.count} photo(s) stay in your portfolio; they're only removed from this category. ` +
      `Links to /categories/${category.slug} will stop working.`;
    if (window.confirm(message)) {
      run(() => deleteCategory({ id: category._id, token }), `Deleted "${category.name}".`);
    }
  };

  // Move one step up/down: the new neighbours are two places away.
  const move = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= categories.length) return;
    const others = categories.filter((_, i) => i !== index);
    const before = others[target - 1];
    const after = others[target];
    run(() =>
      moveCategory({
        id: categories[index]._id,
        ...(before ? { beforeId: before._id } : {}),
        ...(after ? { afterId: after._id } : {}),
        token,
      }),
    );
  };

  return (
    <section style={styles.panel}>
      <h2 style={styles.heading}>Categories</h2>
      <p style={styles.hint}>
        Shown to visitors at /categories in this order. Categories with no photos stay hidden.
      </p>

      {categories.length === 0 ? (
        <p style={styles.hint}>No categories yet. Create your first one below.</p>
      ) : (
        <ul style={styles.list}>
          {categories.map((category, index) =>
            editing?.id === category._id ? (
              <li key={category._id} style={styles.row}>
                <div style={styles.editFields}>
                  <input
                    aria-label="Category name"
                    value={editing.name}
                    maxLength={60}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    style={styles.input}
                  />
                  <input
                    aria-label="Description"
                    placeholder="One-line description (optional)"
                    value={editing.description}
                    maxLength={200}
                    onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                    style={styles.input}
                  />
                  <span style={styles.meta}>
                    The link stays /categories/{category.slug} even if you rename it.
                  </span>
                </div>
                <div style={styles.actions}>
                  <button type="button" onClick={save} disabled={busy} style={styles.primary}>
                    Save
                  </button>
                  <button type="button" onClick={() => setEditing(null)} style={styles.secondary}>
                    Cancel
                  </button>
                </div>
              </li>
            ) : (
              <li key={category._id} style={styles.row}>
                <div style={styles.info}>
                  <strong style={styles.name}>{category.name}</strong>
                  <span style={styles.meta}>
                    {category.count} photo{category.count === 1 ? "" : "s"} · /categories/{category.slug}
                    {category.count === 0 ? " · hidden until it has photos" : ""}
                  </span>
                  {category.description ? <span style={styles.meta}>{category.description}</span> : null}
                </div>
                <div style={styles.actions}>
                  <button
                    type="button"
                    aria-label={`Move ${category.name} up`}
                    disabled={busy || index === 0}
                    onClick={() => move(index, -1)}
                    style={{ ...styles.icon, ...(index === 0 ? styles.disabled : null) }}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${category.name} down`}
                    disabled={busy || index === categories.length - 1}
                    onClick={() => move(index, 1)}
                    style={{ ...styles.icon, ...(index === categories.length - 1 ? styles.disabled : null) }}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setEditing({
                        id: category._id,
                        name: category.name,
                        description: category.description ?? "",
                      })
                    }
                    style={styles.secondary}
                  >
                    Edit
                  </button>
                  <button type="button" onClick={() => remove(category)} disabled={busy} style={styles.secondary}>
                    Delete
                  </button>
                </div>
              </li>
            ),
          )}
        </ul>
      )}

      <form onSubmit={create} style={styles.createRow}>
        <input
          aria-label="New category name"
          placeholder="New category, e.g. Portraits"
          value={newName}
          maxLength={60}
          onChange={(e) => setNewName(e.target.value)}
          style={styles.input}
        />
        <button type="submit" disabled={busy || !newName.trim()} style={styles.primary}>
          Add category
        </button>
      </form>
    </section>
  );
}

const styles = {
  panel: { marginBottom: "2rem", padding: "1.5rem", background: "#fff", border: "1px solid #ddd", maxWidth: "60rem" },
  heading: { margin: "0 0 0.4rem", fontSize: "1.1rem", fontWeight: 400, color: "#1a1a1a" },
  hint: { margin: "0 0 1rem", color: "#7a766f", fontSize: "0.8rem" },
  list: { listStyle: "none", margin: "0 0 1rem", padding: 0, display: "grid", gap: "0.5rem" },
  row: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", padding: "0.75rem", border: "1px solid #eee", flexWrap: "wrap" },
  info: { display: "grid", gap: "0.2rem", minWidth: 0 },
  name: { fontWeight: 400, color: "#1a1a1a" },
  meta: { color: "#7a766f", fontSize: "0.75rem" },
  actions: { display: "flex", gap: "0.4rem", flexWrap: "wrap" },
  editFields: { display: "grid", gap: "0.4rem", flex: "1 1 20rem" },
  createRow: { display: "flex", gap: "0.5rem", flexWrap: "wrap" },
  input: { flex: "1 1 14rem", padding: "0.55rem 0.7rem", border: "1px solid #cfc9be", fontFamily: "inherit", fontSize: "0.85rem", background: "#fff" },
  primary: { padding: "0.55rem 1rem", background: "#1a1a1a", color: "#fff", border: "1px solid #1a1a1a", cursor: "pointer", fontFamily: "inherit" },
  secondary: { padding: "0.55rem 0.9rem", background: "transparent", color: "#1a1a1a", border: "1px solid #1a1a1a", cursor: "pointer", fontFamily: "inherit" },
  disabled: { opacity: 0.3, cursor: "default" },
  icon: { width: "2.2rem", padding: "0.55rem 0", background: "transparent", color: "#1a1a1a", border: "1px solid #cfc9be", cursor: "pointer", fontFamily: "inherit" },
};
