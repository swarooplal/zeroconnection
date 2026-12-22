import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, api, errorText, type Tokens } from '../src/api';
import { deviceBody, useAuth } from '../src/auth';
import { Icon } from '../src/components/Icon';
import { Button, ErrorBox, InfoBox, T } from '../src/components/ui';
import { C, F, R } from '../src/theme';

export default function Login() {
  const { loginWithTokens, notice } = useAuth();
  const inset = useSafeAreaInsets();
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [mobile, setMobile] = useState('');
  const [digits, setDigits] = useState<string[]>(Array(6).fill(''));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [wait, setWait] = useState(0);
  const boxes = useRef<(TextInput | null)[]>([]);
  const clean = mobile.replace(/\D/g, '');

  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait((w) => w - 1), 1000); return () => clearTimeout(t); }, [wait]);

  async function sendOtp() {
    if (clean.length < 10) { setErr('Enter your 10-digit mobile number'); return; }
    setBusy(true); setErr('');
    try { await api('POST', '/v1/auth/otp/request', { mobile: clean }, { auth: false }); setStep('otp'); setDigits(Array(6).fill('')); setWait(30); setTimeout(() => boxes.current[0]?.focus(), 100); }
    catch (x) { setErr(x instanceof ApiError && x.code === 'invalid_mobile' ? 'Enter a valid Indian mobile number' : errorText(x)); }
    finally { setBusy(false); }
  }
  async function verify(code: string) {
    setBusy(true); setErr('');
    try { await loginWithTokens(await api<Tokens>('POST', '/v1/auth/otp/verify', { mobile: clean, code, ...deviceBody() }, { auth: false })); }
    catch (x) { setErr(errorText(x)); setDigits(Array(6).fill('')); boxes.current[0]?.focus(); }
    finally { setBusy(false); }
  }
  function setDigit(i: number, v: string) {
    const d = v.replace(/\D/g, '');
    if (d.length > 1) { // pasted or auto-filled code
      setDigits(d.slice(0, 6).split('').concat(Array(6).fill('')).slice(0, 6));
      if (d.length >= 6) void verify(d.slice(0, 6)); else boxes.current[Math.min(d.length, 5)]?.focus();
      return;
    }
    const next = digits.slice(); next[i] = d; setDigits(next);
    if (d && i < 5) boxes.current[i + 1]?.focus();
    if (next.every(Boolean)) void verify(next.join(''));
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 24, paddingTop: inset.top + 48, paddingBottom: inset.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <View style={s.logo}><Icon name="film" size={26} color="#fff" /></View>
        <T size={13} weight="medium" color={C.ink2} style={{ letterSpacing: 4, marginBottom: 28 }}>ZEROCONNECTION</T>
        <InfoBox text={notice} />
        <ErrorBox text={err} />
        {step === 'phone' ? (
          <View>
            <T size={32} weight="semi" style={{ marginBottom: 8 }}>Sign in</T>
            <T color={C.ink2} style={{ marginBottom: 24 }}>Use your mobile number or Gmail. We will send a one-time code.</T>
            <View style={s.phone}>
              <T weight="semi" style={{ marginRight: 10 }}>+91</T>
              <TextInput testID="mobile" accessibilityLabel="Mobile number" style={s.phoneInput} keyboardType="number-pad" textContentType="telephoneNumber" placeholder="Mobile number" placeholderTextColor={C.ink3} value={mobile} maxLength={14} onChangeText={setMobile} onSubmitEditing={sendOtp} />
            </View>
            <Button testID="send-otp" label={busy ? 'Sending…' : 'Send OTP'} onPress={sendOtp} busy={busy} style={{ marginTop: 16 }} />
            <View style={s.divider}><View style={s.line} /><T size={13} color={C.ink3}>or</T><View style={s.line} /></View>
            <Button label="Continue with Google" kind="secondary" disabled />
            <T size={12} color={C.ink3} style={{ marginTop: 20 }}>Google sign-in turns on once the Google client ID is added. By continuing you agree to the Terms and Privacy Policy.</T>
          </View>
        ) : (
          <View>
            <T size={32} weight="semi" style={{ marginBottom: 8 }}>Enter code</T>
            <T color={C.ink2} style={{ marginBottom: 20 }}>We sent a 6-digit code to +91 {clean}.</T>
            <View style={s.otp}>
              {digits.map((d, i) => (
                <TextInput key={i} ref={(el) => { boxes.current[i] = el; }} accessibilityLabel={`Digit ${i + 1}`} testID={`digit-${i}`} style={s.digit} value={d} editable={!busy} keyboardType="number-pad" textContentType={i === 0 ? 'oneTimeCode' : 'none'} maxLength={i === 0 ? 6 : 1} selectTextOnFocus
                  onChangeText={(v) => setDigit(i, v)} onKeyPress={(e) => { if (e.nativeEvent.key === 'Backspace' && !digits[i] && i > 0) boxes.current[i - 1]?.focus(); }} />
              ))}
            </View>
            <Button label="Verify and continue" onPress={() => verify(digits.join(''))} busy={busy} disabled={digits.some((d) => !d)} />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
              <Button kind="soft" label={wait > 0 ? `Resend in ${wait}s` : 'Resend code'} disabled={wait > 0 || busy} onPress={sendOtp} style={{ minHeight: 40, flex: 1 }} />
              <Button kind="soft" label="Change number" onPress={() => { setStep('phone'); setErr(''); }} style={{ minHeight: 40, flex: 1 }} />
            </View>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  logo: { width: 56, height: 56, borderRadius: 14, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  phone: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: C.line, borderRadius: R.md, paddingHorizontal: 14, minHeight: 52 },
  phoneInput: { flex: 1, fontFamily: F.regular, fontSize: 16, color: C.ink, paddingVertical: 12 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 18 },
  line: { flex: 1, height: 1, backgroundColor: C.line },
  otp: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  digit: { flex: 1, minHeight: 54, borderWidth: 1, borderColor: C.line, borderRadius: R.md, textAlign: 'center', fontFamily: F.semi, fontSize: 22, color: C.ink },
});
