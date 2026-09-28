export default function Sidebar({ animations, activeId, onSelect }) {
  const categories = [...new Set(animations.map(a => a.category))]

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <span className="sidebar-subtitle">Simvo</span>
        <h1 className="sidebar-title">Science</h1>
      </div>
      <nav>
        {categories.map(cat => (
          <div key={cat} className="category">
            <span className="category-label">{cat}</span>
            {animations.filter(a => a.category === cat).map(anim => (
              <button
                key={anim.id}
                className={`nav-item ${anim.id === activeId ? 'active' : ''}`}
                onClick={() => onSelect(anim.id)}
              >
                {anim.label}
              </button>
            ))}
          </div>
        ))}
      </nav>
    </aside>
  )
}
