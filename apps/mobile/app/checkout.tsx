import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, errorText } from '../src/api';
import { useAuth } from '../src/auth';
import { Icon } from '../src/components/Icon';
import { Button, ErrorBox, InfoBox, T } from '../src/components/ui';
import { rupees } from '../src/format';
import { useLoad } from '../src/hooks';
import { C, MARGIN, R } from '../src/theme';
import type { Plan } from '../src/types';
import { includes } from '../src/components/Unlock';

interface Order { orderId: string; amountPaise: number; currency: string; keyId: string }
type Method = 'upi' | 'card' | 'netbanking';
const METHODS: [Method, string, string, string][] = [['upi', 'UPI', 'GPay, PhonePe, Paytm', 'smartphone'], ['card', 'Card', 'Credit or debit card', 'card'], ['netbanking', 'Netbanking', 'All major banks', 'file']];

export default function Checkout() {
  const q = useLocalSearchParams<{ plan?: string; item?: string; name?: string }>();
  const inset = useSafeAreaInsets();
  const { reload } = useAuth();
  const [planId, setPlanId] = useState(q.plan ?? null);
  const item = q.item ?? null; // "photo:<id>" | "bts:<id>" | "video:<id>"
  const itemName = q.name || 'Single item';
  const plans = useLoad(() => api<{ items: Plan[] }>('GET', '/v1/plans'), []);
  const [method, setMethod] = useState<Method>('upi');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [devOrder, setDevOrder] = useState<Order | null>(null);
  const [done, setDone] = useState(false);
  const plan = plans.data?.items.find((p) => p.id === planId);

  async function pay() {
    setBusy(true); setErr('');
    try {
      const [type, itemId] = item ? item.split(':') : [];
      const order = planId ? await api<Order>('POST', '/v1/payments/plan-order', { planId }) : await api<Order>('POST', '/v1/payments/item-order', { type, itemId });
      if (!order.keyId) { setDevOrder(order); return; } // no Razorpay keys on this server: local test mode
      setErr('Online payment opens in the store version of the app. Use the test server for now.');
    } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }
  async function devPay() {
    if (!devOrder) return;
    setBusy(true); setErr('');
    try {
      const st = await api<{ status: string }>('POST', '/v1/payments/dev-complete', { orderId: devOrder.orderId });
      if (st.status !== 'paid') throw new Error('Payment is still pending.');
      await reload(); setDone(true);
    } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }

  if (!planId && !item) return <View style={{ padding: MARGIN, paddingTop: inset.top + 40 }}><T>Nothing to pay for.</T><Button kind="soft" label="See plans" onPress={() => router.replace('/plans')} style={{ marginTop: 16 }} /></View>;
  if (done) return (
    <View style={{ flex: 1, padding: MARGIN, justifyContent: 'center', alignItems: 'center', gap: 12 }}>
      <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={36} color="#fff" /></View>
      <T size={26} weight="semi">Payment successful</T>
      <T color={C.ink2} style={{ textAlign: 'center' }}>{planId ? 'Your plan is active.' : 'It is unlocked.'} Enjoy ZeroConnection.</T>
      <Button label="Start watching" onPress={() => router.dismissTo('/')} style={{ alignSelf: 'stretch', marginTop: 12 }} />
    </View>
  );
  const amount = plan?.price_paise;
  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: MARGIN, paddingTop: inset.top + 12, paddingBottom: inset.bottom + 24 }}>
      <Pressable accessibilityLabel="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={10} style={{ marginBottom: 12 }}><Icon name="arrow-left" size={24} /></Pressable>
      <T size={32} weight="semi" style={{ marginBottom: 16 }}>Checkout</T>
      <ErrorBox text={err} />
      {planId && plans.data && (
        <View style={{ marginBottom: 16 }}>
          <T size={12} weight="semi" color={C.ink2} style={{ letterSpacing: 1, marginBottom: 8 }}>YOUR PLAN</T>
          {plans.data.items.map((p) => (
            <Pressable key={p.id} accessibilityRole="button" accessibilityState={{ selected: planId === p.id }} disabled={busy} onPress={() => { setDevOrder(null); setPlanId(p.id); }}
              style={{ borderWidth: planId === p.id ? 2 : 1, borderColor: planId === p.id ? C.ink : C.line, borderRadius: R.lg, padding: 14, marginBottom: 10 }}>
              <T weight="semi">{p.name} · {rupees(p.price_paise)}</T><T size={13} color={C.ink2}>{includes(p)} · {p.validity_days} days</T>
            </Pressable>
          ))}
        </View>
      )}
      <T size={12} weight="semi" color={C.ink2} style={{ letterSpacing: 1, marginBottom: 8 }}>PAY WITH</T>
      {METHODS.map(([k, label, hint, icon]) => (
        <Pressable key={k} accessibilityRole="button" accessibilityState={{ selected: method === k }} onPress={() => setMethod(k)}
          style={{ flexDirection: 'row', gap: 14, alignItems: 'center', borderWidth: method === k ? 2 : 1, borderColor: method === k ? C.ink : C.line, borderRadius: R.lg, padding: 14, marginBottom: 10 }}>
          <Icon name={icon} size={22} /><View><T weight="semi">{label}</T><T size={13} color={C.ink2}>{hint}</T></View>
        </Pressable>
      ))}
      <View style={{ backgroundColor: C.surface, borderRadius: R.lg, padding: 16, marginTop: 8 }}>
        <T size={18} weight="semi" style={{ marginBottom: 10 }}>Order summary</T>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T color={C.ink2}>{plan ? plan.name : itemName}</T><T weight="semi">{amount ? rupees(amount) : item ? 'Single item' : '…'}</T></View>
        {plan && <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T color={C.ink2}>Validity</T><T weight="semi">{plan.validity_days} days</T></View>}
        {devOrder ? (
          <View style={{ marginTop: 14 }}>
            <InfoBox text={`Test mode: this server has no Razorpay keys yet, so no real payment is taken (${rupees(devOrder.amountPaise)}).`} />
            <Button label="Complete test payment" onPress={devPay} busy={busy} />
          </View>
        ) : <Button style={{ marginTop: 14 }} label={amount ? `Pay ${rupees(amount)}` : 'Pay'} onPress={pay} busy={busy} disabled={!!planId && !plan} />}
        <T size={12} color={C.ink3} style={{ textAlign: 'center', marginTop: 10 }}>Secured by Razorpay</T>
      </View>
    </ScrollView>
  );
}
