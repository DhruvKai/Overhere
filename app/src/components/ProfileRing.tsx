import { Pressable, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Avatar } from '@/components/ui';
import type { Model } from '@/lib/model';
import { useTheme } from '@/lib/theme';

/* Your photo on Profile with how much of your profile is filled in: a green ring around it that fills up to the score
   (the same one as "Finish your profile" under it, and the day 1 and day 3 reminders), and the number under it.
   Tapping it opens the next thing to fill. At 100% it's just the photo. */
const STROKE = 4, GAP = 3;

export function ProfileRing({ m, size, pct, onPress }: { m: Model; size: number; pct: number; onPress?: () => void }) {
  const t = useTheme();
  if (pct >= 100) return <Avatar m={m} id={m.me} size={size} />;
  const box = size + (STROKE + GAP) * 2, r = (box - STROKE) / 2, len = 2 * Math.PI * r;
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button"
      accessibilityLabel={`Your profile is ${pct}% done. Fill in what's next`}
      style={({ pressed }) => ({ width: box, height: box + 8, alignItems: 'center', opacity: pressed ? 0.8 : 1 })}>
      <View style={{ width: box, height: box, alignItems: 'center', justifyContent: 'center' }}>
        {/* the track, then the filled part from the top, clockwise */}
        <Svg width={box} height={box} style={{ position: 'absolute' }}>
          <Circle cx={box / 2} cy={box / 2} r={r} stroke={t.line} strokeWidth={STROKE} fill="none" />
          <Circle cx={box / 2} cy={box / 2} r={r} stroke={t.acc} strokeWidth={STROKE} fill="none" strokeLinecap="round"
            strokeDasharray={`${len} ${len}`} strokeDashoffset={len * (1 - Math.max(0, pct) / 100)}
            transform={`rotate(-90 ${box / 2} ${box / 2})`} />
        </Svg>
        <Avatar m={m} id={m.me} size={size} />
      </View>
      {/* the number, on the bottom of the ring */}
      <View style={{ position: 'absolute', bottom: 0, backgroundColor: t.acc, borderRadius: 99, paddingHorizontal: 7, paddingVertical: 1.5, borderWidth: 2, borderColor: t.card }}>
        <Text style={{ color: t.onAcc, fontSize: 11.5, fontWeight: '800' }}>{pct}%</Text>
      </View>
    </Pressable>
  );
}
