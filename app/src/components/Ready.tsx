import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { planHref } from '@/components/Grow';
import { api } from '@/lib/api';
import { COST, durTxt, learnTaste, liveFrom, tplMeta, tplWant, whenStr, type Tpl } from '@/lib/model';
import { photoOf } from '@/lib/photos';
import { registerPush } from '@/lib/push';
import { useModel, useStore } from '@/lib/store';
import { R, useTheme } from '@/lib/theme';
import { Sheet } from './Sheet';
import { Btn, CatPill, Icon, Meta, Note, P } from './ui';

/* Ready plans (the "Pre-made activity cards" sheet, like MeetToday's Ready Plans): ideas anyone can host. They're never
   shown as meetups: each says "Ready to host", nobody is going, and there's no time or host. Two answers:
   - Host it: the post form, filled in from the card (post.tsx, ?ready=), so only when and where are left.
   - I'd join: counted for people nearby, and when someone near you posts it you get an update (_tpl_note). */

/* the little "Ready to host" label, on the photo (light) or on the page */
export function ReadyTag({ light }: { light?: boolean }) {
  const t = useTheme();
  const fg = light ? '#fff' : t.accink;
  return (
    <View style={[s.tag, { backgroundColor: light ? 'rgba(63,125,78,.92)' : t.acc2 }]}>
      <Icon name="zap" size={12} color={fg} />
      <Text style={{ color: fg, fontSize: 12, fontWeight: '800', letterSpacing: 0.6 }}>READY TO HOST</Text>
    </View>
  );
}

/* What a ready plan is and the two ways to make it happen. Swipe opens it on a right swipe or a tap, Discover on a tap. */
export function ReadySheet({ t: tpl, onClose }: { t: Tpl | null; onClose: () => void }) {
  const t = useTheme();
  const m = useModel();
  const { run, toast, savePriv } = useStore();
  const [busy, setBusy] = useState(false);
  if (!tpl) return null;
  const live = liveFrom(m, tpl);
  const want = tplWant(tpl);

  const host = () => { onClose(); router.push({ pathname: '/post', params: { ready: tpl.key } }); };
  const join = async (on: boolean) => {
    setBusy(true);
    const r = await run(() => api.wantTemplate(tpl.key, on));
    setBusy(false);
    if (r === undefined) return;
    if (on) {
      savePriv(p => learnTaste(p, tpl.cat, 1));
      toast("Got it. When someone near you hosts it, we'll tell you.");
      registerPush(true);   // that update is the point, so now's when notifications are useful
      onClose();
    } else toast('Taken back');
  };

  return (
    <Sheet title="Make it happen" onClose={onClose}>
      <View style={{ borderRadius: R, overflow: 'hidden', height: 170, marginBottom: 14 }}>
        <Image source={photoOf(tpl)} style={StyleSheet.absoluteFill} contentFit="cover" />
        <LinearGradient colors={['transparent', 'rgba(0,0,0,.7)']} locations={[0.4, 1]} style={StyleSheet.absoluteFill} />
        <View style={{ position: 'absolute', top: 12, left: 12 }}><ReadyTag light /></View>
        <Text style={s.sheetTitle} numberOfLines={2}>{tpl.desc}</Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 6, marginBottom: 12 }}>
        <CatPill cat={tpl.cat} tint />
        <Meta icon="clock" text={durTxt(tpl.dur)} />
        <Meta icon="users" text={`Up to ${tpl.cap} people`} />
        <Meta icon="map-pin" text={tpl.venue} />
        <Meta icon="credit-card" text={COST[tpl.cost]} />
      </View>
      {want ? <P small style={{ color: t.accink, fontWeight: '700', marginBottom: 8 }}>{want}</P> : null}
      <P small mute style={{ marginBottom: 14 }}>A ready plan is an idea, not a meetup: nobody is going until someone hosts it. Host it and you pick the day, the place and who comes.</P>

      {live.length ? (
        <View style={{ marginBottom: 14 }}>
          <Note tone="info" icon="calendar">{live.length === 1 ? 'Someone nearby is already hosting this.' : `${live.length} people nearby are already hosting this.`}</Note>
          {live.slice(0, 3).map(a => (
            <Pressable key={a.id} accessibilityRole="button" onPress={() => { onClose(); router.push(planHref(a.id, false)); }}
              style={[s.live, { borderColor: t.line, backgroundColor: t.bg }]}>
              <Icon name="calendar" size={14} color={t.accink} />
              <Text style={{ color: t.ink, fontWeight: '700', flex: 1 }} numberOfLines={1}>{whenStr(a.when)} · {a.venue}</Text>
              <Text style={{ color: t.accink, fontWeight: '700' }}>See it</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <Btn title="Host it" icon="plus" onPress={host} />
      <View style={{ height: 8 }} />
      {tpl.mine ? (
        <Btn title="You'd join · Take it back" kind="ghost" icon="check" onPress={() => join(false)} busy={busy} />
      ) : (
        <Btn title="I'd join if someone hosts" kind="soft" icon="heart" onPress={() => join(true)} busy={busy} />
      )}
    </Sheet>
  );
}

/* Discover: a row of ready plans to scroll sideways, above the plans. */
export function ReadyRow({ list, onOpen }: { list: Tpl[]; onOpen: (t: Tpl) => void }) {
  const t = useTheme();
  if (!list.length) return null;
  return (
    <View style={{ marginBottom: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 8 }}>
        <Text style={{ color: t.ink, fontSize: 16, fontWeight: '800' }}>Ready to host</Text>
        <Text style={{ color: t.mute, fontSize: 13, flex: 1 }} numberOfLines={1}>Pick one, choose when and where</Text>
      </View>
      {/* bleeds to the screen's edges, so the next card peeks in and says "scroll me" */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}>
        {list.map(x => (
          <Pressable key={x.id} accessibilityRole="button" accessibilityLabel={`Ready to host: ${x.desc}. ${tplMeta(x)}`} onPress={() => onOpen(x)}
            style={({ pressed }) => [s.rowCard, { backgroundColor: t.card, borderColor: t.line, opacity: pressed ? 0.85 : 1 }]}>
            <View style={{ height: 96 }}>
              <Image source={photoOf(x)} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
              <View style={{ position: 'absolute', top: 8, left: 8 }}><ReadyTag light /></View>
              {x.mine ? <View style={[s.mine, { backgroundColor: t.acc }]}><Icon name="check" size={12} color={t.onAcc} /></View> : null}
            </View>
            <View style={{ padding: 10, gap: 4, flex: 1 }}>
              <Text style={{ color: t.ink, fontSize: 14, fontWeight: '700' }} numberOfLines={2}>{x.desc}</Text>
              <Text style={{ color: t.mute, fontSize: 12 }} numberOfLines={1}>{tplMeta(x)}</Text>
              <Text style={{ color: x.want ? t.accink : t.mute, fontSize: 12, fontWeight: x.want ? '700' : '400', marginTop: 'auto' }} numberOfLines={1}>
                {x.mine && !x.want ? "You'd join" : tplWant(x)}
              </Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 99, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' },
  sheetTitle: { position: 'absolute', left: 14, right: 14, bottom: 12, color: '#fff', fontSize: 20, fontWeight: '800' },
  live: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, minHeight: 44, marginTop: 6 },
  rowCard: { width: 190, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  mine: { position: 'absolute', top: 8, right: 8, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
