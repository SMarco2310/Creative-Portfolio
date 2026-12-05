/**
 * Toggle which categories something belongs to. Used on each photo card and
 * for choosing categories before an upload.
 */
export function CategoryPills({ categories, selectedIds, onChange, disabled = false }) {
  if (!categories?.length) return null;
  const selected = new Set(selectedIds);

  const toggle = (id) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange([...next]);
  };

  return (
    <div style={styles.wrap} role="group" aria-label="Categories">
      {categories.map((category) => {
        const isOn = selected.has(category._id);
        return (
          <button
            key={category._id}
            type="button"
            aria-pressed={isOn}
            disabled={disabled}
            onClick={() => toggle(category._id)}
            style={{ ...styles.pill, ...(isOn ? styles.on : null) }}
          >
            {isOn ? "✓ " : ""}
            {category.name}
          </button>
        );
      })}
    </div>
  );
}

const styles = {
  wrap: { display: "flex", flexWrap: "wrap", gap: "0.35rem", width: "100%" },
  pill: {
    padding: "0.25rem 0.55rem",
    border: "1px solid #cfc9be",
    background: "transparent",
    color: "#5d5850",
    fontFamily: "inherit",
    fontSize: "0.72rem",
    cursor: "pointer",
    borderRadius: "999px",
  },
  on: { background: "#1a1a1a", borderColor: "#1a1a1a", color: "#fff" },
};
