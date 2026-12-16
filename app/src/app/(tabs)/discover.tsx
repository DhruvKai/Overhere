import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { planHref } from '@/components/Grow';
import { FlashList } from '@shopify/flash-list';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { BackHandler, Platform, Pressable, RefreshControl, Text, View } from 'react-native';
import { FeedbackCard } from '@/components/Feedback';
import { Header } from '@/components/Header';
import { JoinSheet } from '@/components/JoinSheet';
import { PlanMap } from '@/components/PlanMap';
import { ReadyRow, ReadySheet } from '@/components/Ready';
import { Sheet } from '@/components/Sheet';
import { Btn, Chip, Empty, Icon, PlanRow, SaveToggle, type IconName } from '@/components/ui';
import { CityNote, LockedNote } from '@/components/Where';
import {
  alertLabel, alertsOf, canSave, CATS, datePresets, dayKey, DISTS, feed, filterLabels, kmBetween, matchF, myReq, NO_FILTERS, reasons, saved,
  nowOf, readyList, savedFOf, score, spots, type Filters, type Plan, type Sort, type Tod, type Tpl,
} from '@/lib/model';
import { askHere, useHere, type LL } from '@/lib/here';
import { geo } from '@/lib/spots';
import { useModel, useStore, useToggleSave } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import type { Cat } from '@/lib/types';

const SORTS: Record<Sort, [IconName, string, string]> = {
  for: ['star', 'My interests', 'Plans that match what you like come first'],
  soon: ['clock', 'Time', 'Soonest first'],
  near: ['map-pin', 'Distance', 'Closest to you first'],
};
const TODS: [Tod, string][] = [['any', 'Any time'], ['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening'], ['night', 'Night']];
/* ids for saved filters and alerts, the same shape as the website's (sf…/al… and the time in base 36) */
const newId = (p: string) => p + Date.now().toString(36);
const dShow = (k: string) => new Date(k + 'T12:00:00').toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });

/* Every upcoming plan (Swipe's next 7 days included), with the website's filters, sorting, saved
   filters and alerts (tabDiscover in web/app.js). */
export default function Discover() {
  const t = useTheme();
  const m = useModel();
  const { refresh, savePriv, toast } = useStore();
  const toggleSave = useToggleSave();
  const [chosen, setF] = useState<Filters>(NO_FILTERS);
  const [chosenSort, setSort] = useState<Sort>('for');
  /* Distance (the filter and the sort) counts from where the phone is. While location is off both are greyed out and
     set aside, not forgotten: they come back on their own when location does. */
  const here = useHere();
  const f: Filters = useMemo(() => (here ? chosen : { ...chosen, dist: 0 }), [here, chosen]);
  const sort: Sort = !here && chosenSort === 'near' ? 'for' : chosenSort;
  const [pulling, setPulling] = useState(false);
  const [view, setView] = useState<'list' | 'map'>('list');
  /* Back on the map goes to the list first, while Discover is the screen showing */
  useFocusEffect(useCallback(() => {
    if (view !== 'map') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setView('list'); return true; });
    return () => sub.remove();
  }, [view]));
  const [sheet, setSheet] = useState<'filters' | 'sort' | null>(null);
  const [asking, setAsking] = useState<Plan | null>(null);
  const [ready, setReady] = useState<Tpl | null>(null);

  const all = feed(m);
  const list = useMemo(() => {
    const l = all.filter(a => matchF(m, a, f, here));
    if (sort === 'for') return [...l].sort((a, b) => score(m, b) - score(m, a) || a.when - b.when);
    if (sort === 'near' && here) return [...l].sort((a, b) => kmBetween(here, geo(a)) - kmBetween(here, geo(b)) || a.when - b.when);
    return l;
  }, [m, all, f, sort, here]);
  const act = filterLabels(f), sf = savedFOf(m), al = alertsOf(m);
  /* ready plans have no date, time or place yet, so only the category filter applies to them */
  const readies = readyList(m).filter(x => f.cat === 'all' || x.cat === f.cat);
  const label = act.map(x => x[1]).join(' · ').slice(0, 60);
  const alertable = act.some(([k]) => k !== 'date'), alerted = al.some(x => x.label === alertLabel(f));

  const onPull = async () => { setPulling(true); await refresh(); setPulling(false); };
  const clear = (k: 'cat' | 'date' | 'tod' | 'dist') => setF(x => (k === 'date' ? { ...x, dfrom: '', dto: '' } : { ...x, [k]: NO_FILTERS[k] }));
  const saveF = () => {
    if (sf.some(x => x.label === label)) return toast('Already saved');
    const datep = (Object.entries(datePresets(m)).find(([, [, a, b]]) => f.dfrom === a && f.dto === b)?.[0]) || '';
    const n = { id: newId('sf'), label: label || 'All plans', f: { cat: f.cat, tod: f.tod, dist: f.dist, sort, datep } };
    savePriv(p => ({ savedF: [n, ...(Array.isArray(p.savedF) ? p.savedF : [])].slice(0, 10) }));
    toast('Filters saved. Tap them above to use them again.');
  };
  const applyF = (id: string) => {
    const x = sf.find(s => s.id === id);
    if (!x) return;
    const p = x.f.datep ? datePresets(m)[x.f.datep as 'weekend'] : undefined;
    setF({ cat: x.f.cat || 'all', tod: x.f.tod || 'any', dist: +(x.f.dist || 0), dfrom: p ? p[1] : '', dto: p ? p[2] : '' });
    if (x.f.sort) setSort(x.f.sort);
  };
  const saveAlert = () => {
    const n = { id: newId('al'), cat: f.cat, tod: f.tod, dist: f.dist, label: alertLabel(f) };
    savePriv(p => ({ alerts: [...(Array.isArray(p.alerts) ? p.alerts : []), n] }));
    toast(`Alert saved: we'll tell you about new "${n.label}" plans.`);
  };
  const rm = (key: 'savedF' | 'alerts', id: string) => {
    savePriv(p => ({ [key]: (Array.isArray(p[key]) ? p[key] as { id: string }[] : []).filter(x => x.id !== id) }));
    if (key === 'alerts') toast('Alert removed');
  };
  const tool = (icon: IconName, text: string, onPress: () => void, on?: boolean, count?: number) => (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: on ? t.acc : t.line, backgroundColor: on ? t.acc2 : t.card, borderRadius: 99, paddingHorizontal: 12, minHeight: 38 }}>
      <Icon name={icon} size={14} color={on ? t.accink : t.ink2} />
      <Text style={{ color: on ? t.accink : t.ink2, fontWeight: '600', fontSize: 14 }}>{text}</Text>
      {count ? <View style={{ backgroundColor: t.acc, borderRadius: 99, minWidth: 18, paddingHorizontal: 5, alignItems: 'center' }}><Text style={{ color: t.onAcc, fontSize: 12, fontWeight: '800' }}>{count}</Text></View> : null}
    </Pressable>
  );
  const removable = (text: string, onRemove: () => void, onPress?: () => void, icon?: IconName) => (
    <View key={text} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: t.chip, borderColor: t.line, borderWidth: 1, borderRadius: 99, paddingLeft: 10, paddingRight: 4, minHeight: 32 }}>
      <Pressable accessibilityRole="button" disabled={!onPress} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        {icon ? <Icon name={icon} size={12} color={t.accink} /> : null}
        <Text style={{ color: t.ink2, fontSize: 13, fontWeight: '600' }}>{text}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${text}`} hitSlop={8} onPress={onRemove} style={{ padding: 4 }}><Icon name="x" size={12} color={t.mute} /></Pressable>
    </View>
  );

  const head = (
    <View>
      <CityNote />
      <LockedNote />
      <FeedbackCard />
      {sf.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {sf.map(x => removable(x.label, () => rm('savedF', x.id), () => applyF(x.id), 'filter'))}
        </View>
      ) : null}
      {al.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: 10 }}>
          <Icon name="bell" size={13} color={t.mute} /><Text style={{ color: t.mute, fontSize: 13 }}>Your alerts</Text>
          {al.map(x => removable(x.label, () => rm('alerts', x.id)))}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        {tool('filter', 'Filters', () => setSheet('filters'), act.length > 0, act.length)}
        {tool('sliders', SORTS[sort][1], () => setSheet('sort'))}
        {/* List | Map, both always showing with the current one filled (as on the website), so the way back from the
            map is never a mystery. The phone's Back also returns from the map to the list. */}
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', marginLeft: 'auto', borderWidth: 1, borderColor: t.line, backgroundColor: t.card, borderRadius: 99, padding: 3 }}>
          {([['list', 'list', 'List'], ['map', 'map', 'Map']] as const).map(([k, icon, l]) => {
            const on = view === k;
            return (
              <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`${l} view`} onPress={() => setView(k)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 99, paddingHorizontal: 12, minHeight: 30, backgroundColor: on ? t.acc : 'transparent' }}>
                <Icon name={icon} size={14} color={on ? t.onAcc : t.ink2} />
                <Text style={{ color: on ? t.onAcc : t.ink2, fontWeight: '700', fontSize: 14 }}>{l}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      {/* ideas anyone can host, above the plans (MeetToday's Ready Plans); the map shows only real plans */}
      {view === 'list' ? <ReadyRow list={readies} onOpen={setReady} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: 10 }}>
        <Text style={{ color: t.mute, fontSize: 13 }}><Text style={{ fontWeight: '700', color: t.ink }}>{list.length}</Text> {list.length === 1 ? 'plan' : 'plans'}{act.length ? ` of ${all.length}` : ''}</Text>
        {act.map(([k, l]) => removable(l, () => clear(k)))}
      </View>
      {act.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginBottom: 10 }}>
          <Text accessibilityRole="button" onPress={() => setF(NO_FILTERS)} style={{ color: t.accink, fontWeight: '700' }}>Reset</Text>
          {!sf.some(x => x.label === label) ? <Text accessibilityRole="button" onPress={saveF} style={{ color: t.accink, fontWeight: '700' }}>Save these filters</Text> : null}
          {alertable && !alerted ? <Text accessibilityRole="button" onPress={saveAlert} style={{ color: t.accink, fontWeight: '700' }}>Alert me about new matches</Text> : null}
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <Header title="Discover" where />
      {view === 'map' ? <View style={{ flex: 1 }}><View style={{ paddingHorizontal: 16 }}>{head}</View><PlanMap m={m} list={list} here={here} /></View> : (
      <FlashList<Plan>
        data={list}
        keyExtractor={a => a.id}
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingBottom: 24 }}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={onPull} tintColor={t.acc} />}
        renderItem={({ item, index }) => {
          /* why it's suggested, once per run of plans with the same reason (like a section label), not on every card */
          const whyOf = (x?: Plan) => (sort === 'for' && x ? reasons(m, x)[0]?.[0] : undefined);
          const why = whyOf(item) !== whyOf(list[index - 1]) ? whyOf(item) : undefined;
          const rq = myReq(m, item.id);
          return (
            <View>
              {why ? <Text style={{ color: t.accink, fontSize: 12, fontWeight: '700', marginBottom: 4 }}>★ {why}</Text> : null}
              <PlanRow m={m} a={item} here={here} onPress={grown => router.push(planHref(item.id, grown))}
                right={(
                  <View style={{ alignItems: 'flex-end', gap: 8 }}>
                    {canSave(m, item) ? <SaveToggle on={saved(m).includes(item.id)} onPress={() => toggleSave(item.id)} /> : null}
                    {!rq ? (
                      <Pressable accessibilityRole="button" onPress={() => setAsking(item)}
                        style={{ backgroundColor: spots(item) <= 0 ? t.acc2 : t.acc, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 6 }}>
                        <Text style={{ color: spots(item) <= 0 ? t.accink : t.onAcc, fontWeight: '700', fontSize: 12 }}>{spots(item) <= 0 ? 'Full' : 'Request'}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                )} />
            </View>
          );
        }}
        ListHeaderComponent={head}
        ListEmptyComponent={(
          <Empty icon="calendar" title={all.length ? 'No matches' : 'No plans yet'}
            text={all.length ? 'Try different filters.' : readies.length ? 'Be the first: host one of the ready plans above, or post your own.' : 'Be the first to post one.'}>
            {act.length && all.length ? <Btn title="Reset filters" kind="soft" onPress={() => setF(NO_FILTERS)} /> : <Btn title="Post a plan" icon="plus" onPress={() => router.push('/post')} />}
          </Empty>
        )}
      />
      )}
      <JoinSheet plan={asking} onClose={() => setAsking(null)} />
      <ReadySheet t={ready} onClose={() => setReady(null)} />
      {sheet === 'sort' ? (
        <Sheet title="Sort by" onClose={() => setSheet(null)}>
          {(Object.keys(SORTS) as Sort[]).map(k => {
            const off = k === 'near' && !here;   // needs your location
            return (
              <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: sort === k, disabled: off }} disabled={off} onPress={() => { setSort(k); setSheet(null); }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, borderWidth: 1.5, borderColor: sort === k ? t.acc : t.line, backgroundColor: sort === k ? t.acc2 : t.card, marginBottom: 8, opacity: off ? 0.4 : 1 }}>
                <Icon name={SORTS[k][0]} size={18} color={t.accink} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: t.ink, fontWeight: '700', fontSize: 15 }}>{SORTS[k][1]}</Text>
                  <Text style={{ color: t.mute, fontSize: 13 }}>{off ? 'Needs your location' : SORTS[k][2]}</Text>
                </View>
                {sort === k ? <Icon name="check" size={18} color={t.accink} /> : null}
              </Pressable>
            );
          })}
          {!here ? <LocOff what="sort by distance" /> : null}
        </Sheet>
      ) : null}
      {sheet === 'filters' ? <FiltersSheet f={f} set={p => setF(x => ({ ...x, ...p }))} reset={() => setF(NO_FILTERS)} here={here} count={all.filter(a => matchF(m, a, f, here)).length} onClose={() => setSheet(null)} /> : null}
    </View>
  );
}

function H3({ children }: { children: string }) {
  const t = useTheme();
  return <Text style={{ color: t.ink, fontWeight: '700', fontSize: 15, marginTop: 6, marginBottom: 8 }}>{children}</Text>;
}

/* Location is off: why the distance options are greyed out, and a way to turn it on right there. */
function LocOff({ what }: { what: string }) {
  const t = useTheme();
  const { toast } = useStore();
  const [busy, setBusy] = useState(false);
  const turnOn = async () => {
    if (busy) return;
    setBusy(true);
    const r = await askHere();
    setBusy(false);
    if (r === 'nofix') toast("Location is on, but your phone hasn't found where you are yet. Try again in a moment.");
    else if (r === 'denied') toast('Allow location for Overhere in your phone settings to use distance.');
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
      <Icon name="navigation" size={14} color={t.mute} />
      <Text style={{ color: t.mute, fontSize: 13, flex: 1 }}>Turn on location to {what}.</Text>
      <Text accessibilityRole="button" onPress={turnOn} style={{ color: t.accink, fontWeight: '700', fontSize: 13 }}>{busy ? 'Finding you…' : 'Turn on location'}</Text>
    </View>
  );
}

function FiltersSheet({ f, set, reset, here, count, onClose }: { f: Filters; set: (p: Partial<Filters>) => void; reset: () => void; here: LL | null; count: number; onClose: () => void }) {
  const m = useModel();
  const presets = datePresets(m), first = dayKey(nowOf(m));
  const [iosPick, setIosPick] = useState<'dfrom' | 'dto' | null>(null);
  const toDate = (k: string) => new Date((k || first) + 'T12:00:00');
  const pick = (which: 'dfrom' | 'dto') => {
    if (Platform.OS === 'ios') return setIosPick(which);
    DateTimePickerAndroid.open({
      value: toDate(f[which]), mode: 'date', minimumDate: toDate(which === 'dto' ? f.dfrom || first : first),
      maximumDate: which === 'dfrom' && f.dto ? toDate(f.dto) : undefined,
      onChange: (e, d) => { if (e.type === 'set' && d) set({ [which]: dayKey(d.getTime()) }); },
    });
  };
  return (
    <Sheet title="Filters" onClose={onClose}>
      <H3>Category</H3>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
        <Chip label="All" on={f.cat === 'all'} onPress={() => set({ cat: 'all' })} />
        {(Object.keys(CATS) as Cat[]).map(k => <Chip key={k} label={CATS[k].label} icon={CATS[k].icon} on={f.cat === k} onPress={() => set({ cat: k })} />)}
      </View>
      <H3>Date</H3>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
        <Chip icon="calendar" label="Any date" on={!f.dfrom && !f.dto} onPress={() => set({ dfrom: '', dto: '' })} />
        {Object.entries(presets).map(([k, [l, a, b]]) => <Chip key={k} label={l} on={f.dfrom === a && f.dto === b} onPress={() => set({ dfrom: a, dto: b })} />)}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
        <Btn title={f.dfrom ? 'From ' + dShow(f.dfrom) : 'From…'} kind="ghost" onPress={() => pick('dfrom')} style={{ flex: 1, minHeight: 42 }} />
        <Btn title={f.dto ? 'To ' + dShow(f.dto) : 'To…'} kind="ghost" onPress={() => pick('dto')} style={{ flex: 1, minHeight: 42 }} />
      </View>
      {iosPick ? (
        <DateTimePicker value={toDate(f[iosPick])} mode="date" display="inline" minimumDate={toDate(iosPick === 'dto' ? f.dfrom || first : first)}
          onChange={(_e, d) => { if (d) set({ [iosPick]: dayKey(d.getTime()) }); setIosPick(null); }} />
      ) : null}
      <H3>Time of day</H3>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
        {TODS.map(([k, l]) => <Chip key={k} icon={k === 'any' ? 'clock' : undefined} label={l} on={f.tod === k} onPress={() => set({ tod: k })} />)}
      </View>
      <H3>Distance</H3>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: here ? 16 : 10 }}>
        <Chip icon="map-pin" label="Any distance" on={!f.dist} disabled={!here} onPress={() => set({ dist: 0 })} />
        {DISTS.map(k => <Chip key={k} label={`Within ${k} km`} on={f.dist === k} disabled={!here} onPress={() => set({ dist: k })} />)}
      </View>
      {!here ? <LocOff what="filter by distance" /> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {filterLabels(f).length ? <Btn title="Reset" kind="ghost" onPress={reset} style={{ flex: 1 }} /> : null}
        <Btn title={`Show ${count} ${count === 1 ? 'plan' : 'plans'}`} onPress={onClose} style={{ flex: 2 }} />
      </View>
    </Sheet>
  );
}
