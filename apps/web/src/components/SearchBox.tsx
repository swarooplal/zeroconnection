import { Icon } from '@zc/ui';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

/** Search that lives in the top bar: the icon grows into a field, results appear on the page below. */
export default function SearchBox({ onToggle }: { onToggle?: (open: boolean) => void }) {
  const nav = useNavigate();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const onSearch = pathname === '/search';
  const [open, setOpen] = useState(onSearch);
  const [q, setQ] = useState(onSearch ? params.get('q') ?? '' : '');
  const input = useRef<HTMLInputElement>(null);
  const pushed = useRef(false);

  useEffect(() => { onToggle?.(open); }, [open, onToggle]);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  // Leaving the results page by any other route (logo, tabs) folds the bar back.
  useEffect(() => { if (!onSearch && open && !q) setOpen(false); if (!onSearch) pushed.current = false; }, [onSearch]); // eslint-disable-line react-hooks/exhaustive-deps

  function change(v: string) {
    setQ(v);
    const to = `/search?q=${encodeURIComponent(v)}`;
    if (onSearch) nav(to, { replace: true });
    else { pushed.current = true; nav(to); }
  }
  function close() {
    setOpen(false); setQ('');
    if (onSearch) { if (pushed.current) nav(-1); else nav('/', { replace: true }); }
    pushed.current = false;
  }
  const keep = (e: React.MouseEvent) => e.preventDefault(); // keep focus so blur does not collapse the bar mid-click

  return (
    <div className={`sbox${open ? ' open' : ''}`} role="search">
      <button type="button" className="sbtn" aria-label={open ? 'Search' : 'Open search'} aria-expanded={open} onMouseDown={open ? keep : undefined} onClick={() => (open ? input.current?.focus() : setOpen(true))}>
        <Icon name="search" size={20} />
      </button>
      <input
        ref={input} type="search" placeholder="Titles, languages" aria-label="Search videos" value={q} tabIndex={open ? 0 : -1}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape') close(); }}
        onBlur={() => { if (!q.trim()) close(); }}
      />
      {open && q && <button type="button" className="sclear" aria-label="Clear search" onMouseDown={keep} onClick={() => { setQ(''); nav('/search?q=', { replace: true }); input.current?.focus(); }}><Icon name="x" size={16} /></button>}
    </div>
  );
}
