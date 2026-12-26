import { useEffect, useState } from 'react'

// How long "SURE?" stays up, so a stray tap doesn't leave a button waiting.
const DISARM_MS = 5000

// A button that needs a second tap ("SURE? ...") before it does anything.
export default function ConfirmButton({ label, confirm, onConfirm, className = 'xdel' }) {
  const [armed, setArmed] = useState(false)

  useEffect(() => {
    if (!armed) return undefined
    const timer = setTimeout(() => setArmed(false), DISARM_MS)
    return () => clearTimeout(timer)
  }, [armed])

  function handleClick() {
    setArmed(!armed)
    if (armed) onConfirm()
  }

  return (
    <button type="button" className={className} onClick={handleClick}>
      {armed ? `SURE? ${confirm}` : label}
    </button>
  )
}
