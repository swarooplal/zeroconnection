import { Icon } from '@zc/ui';
import { useEffect, useRef, useState } from 'react';

/** Heart icon that pops, with a ring and a few sparks, when it turns from not-liked to liked (not on first render). */
export function Heart({ on, size = 20 }: { on: boolean; size?: number }) {
  const before = useRef(on);
  const [pop, setPop] = useState(false);
  useEffect(() => {
    if (on && !before.current) {
      setPop(true);
      const t = window.setTimeout(() => setPop(false), 800);
      before.current = on;
      return () => window.clearTimeout(t);
    }
    before.current = on;
  }, [on]);
  return (
    <span className={`heart${pop ? ' pop' : ''}`} aria-hidden="true">
      <Icon name="heart" size={size} filled={on} />
      {pop && <i className="ring" />}
      {pop && [0, 60, 120, 180, 240, 300].map((a) => <i key={a} className="spark" style={{ ['--a' as string]: `${a}deg` }} />)}
    </span>
  );
}
