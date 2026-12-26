import { useState } from 'react'
import ConfirmButton from './ConfirmButton.jsx'

// The ... menu: a row of rarely used actions that opens under the card.
// Actions with `confirm` need a second tap ("SURE? ...") before they run.
export default function MoreMenu({ actions }) {
  const [open, setOpen] = useState(false)
  if (actions.length === 0) return null

  function run(action) {
    setOpen(false)
    action.onClick()
  }

  return (
    <>
      {open && (
        <div className="morerow">
          {actions.map((a) =>
            a.confirm ? (
              <ConfirmButton key={a.label} label={a.label} confirm={a.confirm} onConfirm={() => run(a)} />
            ) : (
              <button key={a.label} type="button" className="xdel" onClick={() => run(a)}>
                {a.label}
              </button>
            ),
          )}
        </div>
      )}
      <button type="button" className={`calbtn more ${open ? 'open' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'X' : '...'}
      </button>
    </>
  )
}
