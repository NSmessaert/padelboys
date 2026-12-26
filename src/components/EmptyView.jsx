// `children`: what to do about it, for example a button.
export default function EmptyView({ title, note, children }) {
  return (
    <section>
      <div className="box soon">
        <div className="big p2">{title}</div>
        {note}
        {children}
      </div>
    </section>
  )
}
