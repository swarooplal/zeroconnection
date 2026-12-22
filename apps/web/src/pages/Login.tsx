import { LogoMark, LogoStacked } from '@zc/ui';
import { useEffect, useRef, useState } from 'react';
import { ApiError, api, errorText, type Tokens } from '../api';
import { deviceBody, useAuth } from '../auth';

const GOOGLE_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '';

function GoogleButton({ onToken }: { onToken: (idToken: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const cb = useRef(onToken);
  cb.current = onToken;
  useEffect(() => {
    if (!GOOGLE_ID) return;
    const init = () => {
      const g = (window as any).google?.accounts?.id;
      if (!g || !box.current) return;
      g.initialize({ client_id: GOOGLE_ID, callback: (r: { credential: string }) => cb.current(r.credential) });
      g.renderButton(box.current, { theme: 'outline', size: 'large', text: 'continue_with', width: Math.min(400, box.current.clientWidth || 400) });
    };
    if ((window as any).google?.accounts?.id) { init(); return; }
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = init;
    document.head.appendChild(s);
  }, []);
  if (!GOOGLE_ID) return <button className="btn secondary block" disabled title="Add VITE_GOOGLE_CLIENT_ID to enable Google sign-in">Continue with Google</button>;
  return <div ref={box} style={{ display: 'flex', justifyContent: 'center', minHeight: 44 }} />;
}

export default function Login() {
  const { loginWithTokens, notice } = useAuth();
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [mobile, setMobile] = useState('');
  const [digits, setDigits] = useState<string[]>(Array(6).fill(''));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [wait, setWait] = useState(0);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const clean = mobile.replace(/\D/g, '');

  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait((w) => w - 1), 1000); return () => clearTimeout(t); }, [wait]);

  async function sendOtp(e?: React.FormEvent) {
    e?.preventDefault();
    if (clean.length < 10) { setErr('Enter your 10-digit mobile number'); return; }
    setBusy(true); setErr('');
    try { await api('POST', '/v1/auth/otp/request', { mobile: clean }, { auth: false }); setStep('otp'); setDigits(Array(6).fill('')); setWait(30); setTimeout(() => boxes.current[0]?.focus(), 0); }
    catch (x) { setErr(x instanceof ApiError && x.code === 'invalid_mobile' ? 'Enter a valid Indian mobile number' : errorText(x)); }
    finally { setBusy(false); }
  }

  async function verify(code: string) {
    setBusy(true); setErr('');
    try {
      const t = await api<Tokens>('POST', '/v1/auth/otp/verify', { mobile: clean, code, ...deviceBody() }, { auth: false });
      await loginWithTokens(t);
    } catch (x) { setErr(errorText(x)); setDigits(Array(6).fill('')); boxes.current[0]?.focus(); }
    finally { setBusy(false); }
  }

  function setDigit(i: number, v: string) {
    const d = v.replace(/\D/g, '');
    if (d.length > 1) { // paste of the whole code
      const next = d.slice(0, 6).split('').concat(Array(6).fill('')).slice(0, 6);
      setDigits(next);
      if (d.length >= 6) void verify(d.slice(0, 6)); else boxes.current[Math.min(d.length, 5)]?.focus();
      return;
    }
    const next = digits.slice(); next[i] = d; setDigits(next);
    if (d && i < 5) boxes.current[i + 1]?.focus();
    if (next.every(Boolean)) void verify(next.join(''));
  }

  async function google(idToken: string) {
    setBusy(true); setErr('');
    try { await loginWithTokens(await api<Tokens>('POST', '/v1/auth/google', { idToken, ...deviceBody() }, { auth: false })); }
    catch (x) { setErr(errorText(x)); } finally { setBusy(false); }
  }

  return (
    <div className="login">
      <div className="brand"><div><LogoStacked size={72} /><p>Every story, one connection.</p></div></div>
      <div className="formside">
        <div className="box">
          <div className="mobilelogo"><LogoMark size={56} /></div>
          {notice && <div className="info" role="status">{notice}</div>}
          {err && <div className="err" role="alert">{err}</div>}
          {step === 'phone' ? (
            <form onSubmit={sendOtp}>
              <h1>Sign in</h1>
              <p className="muted" style={{ margin: '0 0 24px' }}>Use your mobile number or Gmail. We will send a one-time code.</p>
              <div className="phone"><b>+91</b><input type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="Mobile number" aria-label="Mobile number" value={mobile} maxLength={14} onChange={(e) => setMobile(e.target.value)} /></div>
              <button className="btn block" style={{ marginTop: 16 }} disabled={busy}>{busy ? 'Sending…' : 'Send OTP'}</button>
              <div className="divider">or</div>
              <GoogleButton onToken={google} />
              <p className="small muted" style={{ marginTop: 20 }}>By continuing you agree to the Terms and Privacy Policy.</p>
            </form>
          ) : (
            <div>
              <h1>Enter code</h1>
              <p className="muted" style={{ margin: '0 0 8px' }}>We sent a 6-digit code to +91 {clean}.</p>
              <div className="otp" role="group" aria-label="One-time code">
                {digits.map((d, i) => (
                  <input key={i} ref={(el) => { boxes.current[i] = el; }} inputMode="numeric" autoComplete={i === 0 ? 'one-time-code' : 'off'} aria-label={`Digit ${i + 1}`} value={d} disabled={busy}
                    onChange={(e) => setDigit(i, e.target.value)} onKeyDown={(e) => { if (e.key === 'Backspace' && !digits[i] && i > 0) boxes.current[i - 1]?.focus(); }} />
                ))}
              </div>
              <button className="btn block" disabled={busy || digits.some((d) => !d)} onClick={() => verify(digits.join(''))}>{busy ? 'Checking…' : 'Verify and continue'}</button>
              <p className="small muted" style={{ marginTop: 16 }}>
                <button className="btn soft" style={{ minHeight: 36, padding: '6px 12px' }} disabled={wait > 0 || busy} onClick={() => sendOtp()}>{wait > 0 ? `Resend in ${wait}s` : 'Resend code'}</button>{' '}
                <button className="btn soft" style={{ minHeight: 36, padding: '6px 12px' }} onClick={() => { setStep('phone'); setErr(''); }}>Change number</button>
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
