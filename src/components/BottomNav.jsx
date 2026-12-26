const TABS = [
  { id: 'home', icon: '▦', label: 'HOME' },
  { id: 'matches', icon: '◉', label: 'MATCHES' },
  { id: 'stats', icon: '▲', label: 'STATS' },
  { id: 'account', icon: '☺', label: 'ACCOUNT' },
]

// `badges`: tab id → how many things wait for you there; 0 shows nothing.
export default function BottomNav({ active, badges = {}, onChange }) {
  return (
    <nav>
      {TABS.map((tab) => (
        <a key={tab.id} className={active === tab.id ? 'on' : ''} onClick={() => onChange(tab.id)}>
          <span className="ic">
            {tab.icon}
            {badges[tab.id] > 0 && <span className="badge p2">{badges[tab.id]}</span>}
          </span>
          {tab.label}
        </a>
      ))}
    </nav>
  )
}
