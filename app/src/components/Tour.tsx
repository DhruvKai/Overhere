import { usePathname } from 'expo-router';
import { PlatformPressable } from 'expo-router/react-navigation';
import type { BottomTabBarButtonProps } from 'expo-router/tabs';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { AccessibilityInfo, BackHandler, Pressable, Text, View, type LayoutChangeEvent, type ViewInstance } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { introPending } from '@/components/Intro';
import { tipsOf } from '@/lib/feedback';
import { useStore } from '@/lib/store';
import { R, useTheme } from '@/lib/theme';

/* The first-time tour (approved 29 Nov 2026): on Swipe, one button at a time is lit up in a dimmed screen, with a line
   or two on what it does, then the next. Skip on every step. It's for new people only (no plans hosted or asked to
   join yet), and once skipped or finished it's kept in profiles.state.tips.tour, so it never comes back on any phone.
   A step whose button isn't on screen (no plans nearby: no card or join button) is left out.
   The screens mark what each step points at with useTourSpot; the tour measures it when the step comes up. */
export type TourKey = 'card' | 'join' | 'discover' | 'post' | 'plans' | 'bell';
const STEPS: { k: TourKey; title: string; text: string; radius: number }[] = [
  { k: 'card', title: 'Tap a plan to see it all', text: "It opens with the details: who's hosting, where, when and who's going.", radius: R + 4 },
  { k: 'join', title: 'Like it? Ask to join', text: 'Swipe right or tap here. The host picks who comes.', radius: 29 },
  { k: 'discover', title: 'Every plan near you', text: 'On a list or a map, and further ahead than this week.', radius: 16 },
  { k: 'post', title: 'Already going somewhere?', text: 'Post your plan and choose who joins you.', radius: 26 },
  { k: 'plans', title: 'Your plans and their group chats', text: "For the ones you're hosting or going to.", radius: 16 },
  { k: 'bell', title: 'Updates', text: 'Join requests, approvals and new messages show up here.', radius: 19 },
];
const PAD = 6;          // room between a button and the edge of its lit-up hole
const GAP = 12;         // between the hole and the caption
const EDGE = 16;        // the caption keeps this far from the sides of the screen

/* What each step points at. One of each at a time: a screen marks its button while it's mounted. */
const spots = new Map<TourKey, RefObject<ViewInstance | null>>();

/* Marks a view as what step k points at. Pass the ref the view already has, or use the one this returns.
   Without k (a button that's only on the tour on one screen) it does nothing. */
export function useTourSpot(k: TourKey | undefined, own?: RefObject<ViewInstance | null>) {
  const mine = useRef<ViewInstance>(null);
  const ref = own ?? mine;
  useEffect(() => {
    if (!k) return;
    spots.set(k, ref);
    return () => { if (spots.get(k) === ref) spots.delete(k); };
  }, [k, ref]);
  return ref;
}

/* A tab bar button that the tour can point at: the default button inside a view it can measure. */
export function TourTab({ spot, style, ...p }: BottomTabBarButtonProps & { spot: TourKey }) {
  const ref = useTourSpot(spot);
  return (
    <View ref={ref} collapsable={false} style={{ flex: 1 }}>
      <PlatformPressable {...p} style={[style, { flex: 1 }]} />
    </View>
  );
}

type Box = { x: number; y: number; w: number; h: number };
const measure = (v: ViewInstance | null | undefined) => new Promise<Box | null>(done => {
  if (!v) return done(null);
  v.measureInWindow((x, y, w, h) => done(w > 0 && h > 0 ? { x, y, w, h } : null));
});

/* Over the tabs (app/(tabs)/_layout.tsx). It shows on Swipe only, and waits until the startup animation is over. */
export function Tour() {
  const t = useTheme(), insets = useSafeAreaInsets(), still = useReducedMotion();
  const { model, savePriv } = useStore();
  const onSwipe = usePathname() === '/';
  const due = !!model && !tipsOf(model).tour
    && !model.acts.some(a => a.host === model.me) && !model.reqs.some(r => r.user === model.me);
  const [steps, setSteps] = useState<typeof STEPS | null>(null);
  const [i, setI] = useState(0);
  const [ended, setEnded] = useState(false);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [hole, setHole] = useState<Box | null>(null);
  const [capH, setCapH] = useState(150);
  const root = useRef<ViewInstance>(null);
  const live = due && onSwipe && !ended;

  /* Start a moment after Swipe is on screen (and the startup animation has gone), with the steps whose buttons are there. */
  useEffect(() => {
    if (!live || steps) return;
    const id = setInterval(() => {
      if (introPending()) return;
      clearInterval(id);
      setSteps(STEPS.filter(s => !!spots.get(s.k)?.current));
    }, 700);
    return () => clearInterval(id);
  }, [live, steps]);

  /* Kept as seen only once a step has really been on screen: if no button could be shown at all (a phone too busy to
     lay them out), it simply tries again next time. */
  const shown = useRef(false);
  const finish = useCallback(() => {
    setEnded(true);
    if (shown.current) savePriv(p => ({ tips: { ...(p.tips as object), tour: true } }));
  }, [savePriv]);
  const next = useCallback(() => {
    if (!steps || i >= steps.length - 1) finish();
    else setI(i + 1);
  }, [steps, i, finish]);

  /* Where this step's button is, from the top left of the tour itself. Again when the screen turns or changes size.
     A busy phone can take a moment to lay things out, so a button that measures as nothing is tried again for about 3
     seconds; only one that has gone (the card, once no plans are left) or never shows up is skipped. */
  const step = steps?.[i];
  useEffect(() => {
    if (!live || !step || !size) return;
    let gone = false, tries = 0;
    const find = async () => {
      if (gone) return;
      const v = spots.get(step.k)?.current;
      if (!v) { next(); return; }
      const [b, o] = await Promise.all([measure(v), measure(root.current)]);
      if (gone) return;
      if (b && o) {
        shown.current = true;
        setHole({ x: b.x - o.x - PAD, y: b.y - o.y - PAD, w: b.w + PAD * 2, h: b.h + PAD * 2 });
        return;
      }
      if (++tries < 20) { setTimeout(find, 150); return; }
      console.warn(`Tour: couldn't place step ${step.k} (${b ? '' : 'button '}${o ? '' : 'tour '}not laid out)`);
      next();
    };
    requestAnimationFrame(find);
    return () => { gone = true; };
  }, [live, step, size, next]);

  useEffect(() => {
    if (!live || !step) return;
    AccessibilityInfo.announceForAccessibility(`${step.title}. ${step.text}`);
  }, [live, step]);

  /* Android's back button skips the tour */
  useEffect(() => {
    if (!live || !steps?.length) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { finish(); return true; });
    return () => sub.remove();
  }, [live, steps, finish]);

  /* The hole moves from one button to the next (or jumps there with Reduce motion on). The dim is one huge border
     around it, so the hole keeps its round corners. */
  const hx = useSharedValue(0), hy = useSharedValue(0), hw = useSharedValue(0), hh = useSharedValue(0), hr = useSharedValue(0);
  useEffect(() => {
    if (!hole || !step) return;
    const first = hw.get() === 0;
    const go = (v: typeof hx, to: number) => v.set(still || first ? to : withTiming(to, { duration: 260 }));
    go(hx, hole.x); go(hy, hole.y); go(hw, hole.w); go(hh, hole.h); go(hr, step.radius + PAD);
  }, [hole, step, still, hx, hy, hw, hh, hr]);
  const B = size ? Math.max(size.w, size.h) * 2 : 2000;
  const dimStyle = useAnimatedStyle(() => ({
    left: hx.get() - B, top: hy.get() - B, width: hw.get() + B * 2, height: hh.get() + B * 2, borderRadius: hr.get() + B,
  }), [B]);
  const ringStyle = useAnimatedStyle(() => ({
    left: hx.get(), top: hy.get(), width: hw.get(), height: hh.get(), borderRadius: hr.get(),
  }));

  if (!live || !steps?.length || !step) return null;

  /* The caption goes under the hole if it fits, else over it, else inside its top (the card fills the screen). */
  let cap: { top: number; left: number; width: number } | null = null;
  if (size && hole) {
    const width = Math.min(size.w - EDGE * 2, 340);
    const below = size.h - insets.bottom - (hole.y + hole.h), above = hole.y - insets.top;
    const top = below >= capH + GAP * 2 ? hole.y + hole.h + GAP
      : above >= capH + GAP * 2 ? hole.y - GAP - capH
      : hole.y + EDGE;
    const left = Math.max(EDGE, Math.min(size.w - EDGE - width, hole.x + hole.w / 2 - width / 2));
    cap = { top, left, width };
  }
  const last = i === steps.length - 1;

  return (
    <Animated.View ref={root} collapsable={false} entering={FadeIn.duration(250)} accessibilityViewIsModal
      onLayout={(e: LayoutChangeEvent) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      onStartShouldSetResponder={() => true}
      style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, overflow: 'hidden' }}>
      {hole ? (
        <>
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', borderWidth: B, borderColor: 'rgba(0,0,0,.62)' }, dimStyle]} />
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', borderWidth: 2.5, borderColor: t.acc }, ringStyle]} />
        </>
      ) : <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,.62)' }} />}
      {cap ? (
        <Animated.View key={step.k} entering={FadeIn.duration(200)} accessibilityLiveRegion="polite"
          onLayout={(e: LayoutChangeEvent) => setCapH(e.nativeEvent.layout.height)}
          style={{ position: 'absolute', top: cap.top, left: cap.left, width: cap.width, backgroundColor: t.card, borderRadius: 18, padding: 16,
            shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 8 }}>
          <Text accessibilityRole="header" style={{ color: t.ink, fontSize: 17, fontWeight: '800', marginBottom: 4 }}>{step.title}</Text>
          <Text style={{ color: t.ink2, fontSize: 15, lineHeight: 21 }}>{step.text}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 14 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Skip the tour" onPress={finish} hitSlop={8}
              style={({ pressed }) => ({ paddingVertical: 8, paddingRight: 12, opacity: pressed ? 0.6 : 1 })}>
              <Text style={{ color: t.mute, fontSize: 15, fontWeight: '700' }}>Skip</Text>
            </Pressable>
            <Text style={{ flex: 1, textAlign: 'center', color: t.mute, fontSize: 13 }}>{i + 1} of {steps.length}</Text>
            <Pressable accessibilityRole="button" onPress={next}
              style={({ pressed }) => ({ backgroundColor: t.acc, borderRadius: 99, paddingVertical: 9, paddingHorizontal: 20, opacity: pressed ? 0.85 : 1 })}>
              <Text style={{ color: t.onAcc, fontSize: 15, fontWeight: '700' }}>{last ? 'Done' : 'Next'}</Text>
            </Pressable>
          </View>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}
