import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { FeedbackCard } from '@/components/Feedback';
import { Header } from '@/components/Header';
import { JoinSheet } from '@/components/JoinSheet';
import { ReadySheet } from '@/components/Ready';
import { Sheet } from '@/components/Sheet';
import { SwipeDeck } from '@/components/SwipeDeck';
import { Btn, Empty, P } from '@/components/ui';
import { CityNote, LockedNote } from '@/components/Where';
import { tipsOf } from '@/lib/feedback';
import { deckMix, dismissed, isTpl, learnTaste, skippedTpl, type Plan, type Tpl } from '@/lib/model';
import { useModel, useStore } from '@/lib/store';

/* Plans in the next 7 days, one card at a time, with ready plans (ideas anyone can host) among them and after them. */
export default function Swipe() {
  const m = useModel();
  const { savePriv, askMicro } = useStore();
  const [asking, setAsking] = useState<Plan | null>(null);
  const [skipping, setSkipping] = useState<Plan | Tpl | null>(null);
  const [ready, setReady] = useState<Tpl | null>(null);
  const cards = deckMix(m);
  /* the first skip asks "are you sure?" once, then never again (profiles.state.tips.swipe_left, shared with the website) */
  const sure = !!tipsOf(m).swipe_left;

  const skip = (a: Plan | Tpl, first?: boolean) => {
    /* a ready plan is kept by its key in skipTpl, a plan by its id in dismissed */
    savePriv(p => ({
      ...(isTpl(a) ? { skipTpl: [...skippedTpl({ ...m, priv: p }), a.key].slice(-50) } : { dismissed: [...dismissed({ ...m, priv: p }), a.id] }),
      ...learnTaste(p, a.cat, -0.5), ...(first ? { tips: { ...(p.tips as object), swipe_left: true } } : {}),
    }));
    askMicro('swipe');
  };
  const onSwipe = (a: Plan | Tpl, dir: 'left' | 'right') => {
    if (dir === 'right') { if (isTpl(a)) setReady(a); else setAsking(a); }
    else if (!sure) setSkipping(a);
    else skip(a);
  };

  return (
    <View style={{ flex: 1 }}>
      {/* one short line (logo, city, bell) so the card gets the room */}
      <Header title="This week" logo where slim tour />
      <View style={{ paddingHorizontal: 16 }}><CityNote /><LockedNote /><FeedbackCard /></View>
      {cards.length ? (
        <View style={{ flex: 1, paddingHorizontal: 14, paddingBottom: 12 }}>
          <SwipeDeck m={m} cards={cards} onSwipe={onSwipe} onReady={setReady} holdLeft={!sure} />
        </View>
      ) : (
        <Empty icon="sun" title="You've seen everything nearby" text="Nothing else is on in the next 7 days. Discover has plans further out, or post your own.">
          <Btn title="Open Discover" onPress={() => router.navigate('/discover')} />
          <View style={{ height: 10 }} />
          <Btn title="Post a plan" kind="ghost" icon="plus" onPress={() => router.push('/post')} />
        </Empty>
      )}
      <JoinSheet plan={asking} onClose={() => setAsking(null)} />
      <ReadySheet t={ready} onClose={() => setReady(null)} />
      {skipping ? (
        <Sheet title={isTpl(skipping) ? 'Skip this idea?' : 'Skip this plan?'} onClose={() => setSkipping(null)}>
          <P style={{ marginBottom: 16 }}>Swiping left skips <P style={{ fontWeight: '700' }}>{skipping.desc}</P>. You won&apos;t see it here again.</P>
          <Btn title="OK" onPress={() => { skip(skipping, true); setSkipping(null); }} />
          <View style={{ height: 8 }} />
          <Btn title="Cancel" kind="ghost" onPress={() => setSkipping(null)} />
        </Sheet>
      ) : null}
    </View>
  );
}
