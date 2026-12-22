import { Icon } from '@zc/ui';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { dateOnly } from '../format';

export default function Success() {
  const { me } = useAuth();
  const sub = me?.subscription;
  return (
    <div className="wrap page">
      <div className="success">
        <div className="tick"><Icon name="check" size={36} /></div>
        <h1>Payment successful</h1>
        <p className="muted">{sub ? `${sub.planName} is active until ${dateOnly(sub.endsAt)}.` : 'Your purchase is ready.'}</p>
        <Link className="btn block" to="/">Start watching</Link>
        <Link className="btn secondary block" style={{ marginTop: 10 }} to="/account/subscription">View my subscription</Link>
      </div>
    </div>
  );
}
