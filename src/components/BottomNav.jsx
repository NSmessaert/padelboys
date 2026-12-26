const TABS = [
  { id: 'home', icon: '▦', label: 'HOME' },
  { id: 'matches', icon: '◉', label: 'MATCHES' },
  { id: 'plan', icon: '+', label: 'PLAN', plus: true },
  { id: 'stats', icon: '▲', label: 'STATS' },
  { id: 'account', icon: '☺', label: 'ACCOUNT' },
]

// The plus tab stands out from the bar: planning a game is what the app needs
// people to do most.
// `badges`: tab id → how many things wait for you there; 0 shows nothing.
export default function BottomNav({ active, badges = {}, onChange }) {
  return (
    <nav>
      {TABS.map((tab) => (
        <a
          key={tab.id}
          className={[tab.plus ? 'plus' : '', active === tab.id ? 'on' : ''].join(' ').trim()}
          onClick={() => onChange(tab.id)}
        >
          <span className={tab.plus ? 'plusbox p2' : 'ic'}>
            {tab.icon}
            {badges[tab.id] > 0 && <span className="badge p2">{badges[tab.id]}</span>}
          </span>
          {tab.label}
        </a>
      ))}
    </nav>
  )
}
