import { useState } from 'react'

// Long lists are shown a page at a time, so the Lift screens do not scroll.
export function usePaged(list, size) {
  const [page, setPage] = useState(0)
  const pages = Math.max(1, Math.ceil(list.length / size))
  const current = Math.min(page, pages - 1)
  return { items: list.slice(current * size, (current + 1) * size), page: current, pages, setPage }
}

export function Pager({ page, pages, setPage, label, children }) {
  if (pages <= 1 && !children) return null
  return (
    <div className="pager">
      <button type="button" className="key" aria-label="Previous" disabled={page <= 0} onClick={() => setPage(page - 1)}>
        ‹
      </button>
      <span className="pager-label">{label || `${page + 1} / ${pages}`}</span>
      <button type="button" className="key" aria-label="Next" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
        ›
      </button>
      {children}
    </div>
  )
}
