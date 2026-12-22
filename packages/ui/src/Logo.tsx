// Brand marks taken from the Figma file (Logo/Mark). The wordmark is live text in
// Montserrat Light with 32% tracking, as the design spec says.
const MARK = 'M0.28417 0H31.5923V5.15212H0.28417V0ZM0.247104 26.8108H31.5429V31.9629H0.247104V26.8108ZM23.2278 5.15212H31.5923L30.9251 5.76988L29.3683 7.32664L27.5151 9.10579L8.64865 26.8108H0.247104L0.407722 26.6873L2.47104 24.7475L23.2278 5.15212ZM2.57112 24.619C1.0269 22.241 0.145032 19.494 0.0164591 16.6615C-0.112114 13.829 0.517269 11.0135 1.83969 8.50533L3.97097 9.62842C2.84842 11.7576 2.31422 14.1476 2.42347 16.5521C2.53271 18.9565 3.28144 21.2883 4.59243 23.3069L2.57112 24.619ZM29.3498 7.32788C30.8816 9.71394 31.7492 12.4655 31.863 15.2986C31.9768 18.1318 31.3327 20.944 29.9972 23.4453L27.8721 22.311C29.0061 20.1878 29.5531 17.8006 29.4567 15.3954C29.3602 12.9903 28.6239 10.6545 27.3236 8.62888L29.3498 7.32788Z';

export function LogoMark({ size = 32, color = 'currentColor' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" role="img" aria-label="ZeroConnection" xmlns="http://www.w3.org/2000/svg">
      <path d={MARK} fill={color} />
    </svg>
  );
}

const WORD = { fontFamily: "'Montserrat', 'Inter', sans-serif", fontWeight: 300, letterSpacing: '0.32em', textTransform: 'uppercase' as const, whiteSpace: 'nowrap' as const };

/** Mark + wordmark on one line (nav bars, sidebars). */
export function LogoLockup({ height = 24, showWord = true }: { height?: number; showWord?: boolean }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: Math.round(height * 0.42), color: 'var(--ink, #171A20)' }}>
      <LogoMark size={height} />
      {showWord && <span style={{ ...WORD, fontSize: Math.round(height * 0.58) }}>ZeroConnection</span>}
    </span>
  );
}

/** Large mark with the wordmark under it (login, splash). */
export function LogoStacked({ size = 72 }: { size?: number }) {
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: Math.round(size * 0.3), color: 'var(--ink, #171A20)' }}>
      <LogoMark size={size} />
      <span style={{ ...WORD, fontSize: Math.round(size * 0.24) }}>ZeroConnection</span>
    </span>
  );
}
