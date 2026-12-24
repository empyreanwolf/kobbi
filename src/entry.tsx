import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

const purple = '#8466aa';
const ink = '#30283d';

function Face({ x, y, baby = false }: { x: number; y: number; baby?: boolean }) {
  const eye = baby ? 7 : 9;
  return (
    <G transform={`translate(${x} ${y})`}>
      <Circle r={baby ? 25 : 29} fill={baby ? '#f9cda9' : '#efbd9e'} />
      <Circle cx={-eye} cy={1} r={2.6} fill="#49343b" />
      <Circle cx={eye} cy={1} r={2.6} fill="#49343b" />
      <Path d="M-5 11 Q0 16 5 11" fill="none" stroke="#995955" strokeWidth={1.8} strokeLinecap="round" />
    </G>
  );
}

function Family({ compact }: { compact: boolean }) {
  return (
    <View style={{ width: '100%', maxWidth: compact ? 280 : 355, aspectRatio: 355 / 150, alignSelf: 'center' }}>
      <Svg width="100%" height="100%" viewBox="0 0 355 150" accessibilityLabel="Family illustration">
        <G fill="white" opacity={0.72}>
          <Circle cx={50} cy={35} r={13} /><Circle cx={303} cy={23} r={10} />
          <Path d="M9 87Q22 63 42 87Q24 111 9 87 M313 77Q332 51 347 77Q330 101 313 77" />
        </G>
        <Ellipse cx={178} cy={136} rx={120} ry={8} fill="#dcd0eb" />
        <Rect x={71} y={65} width={87} height={69} rx={32} fill="#9575bb" />
        <Rect x={198} y={65} width={87} height={69} rx={32} fill="#90b9aa" />
        <Circle cx={116} cy={44} r={37} fill="#594349" />
        <Face x={116} y={50} />
        <Path d="M85 44 Q116 28 147 44 Q117 -8 85 44" fill="#594349" />
        <Circle cx={240} cy={44} r={37} fill="#403a47" />
        <Face x={240} y={50} />
        <Path d="M209 41 Q239 26 271 41 Q240 -6 209 41" fill="#403a47" />
        <Rect x={143} y={94} width={69} height={46} rx={23} fill="#f7cf85" />
        <Face x={178} y={85} baby />
        <Path d="M170 62 Q181 47 186 63" stroke="#78554b" strokeWidth={4} strokeLinecap="round" fill="none" />
      </Svg>
    </View>
  );
}

export function Entry({ back, children }: { back?: () => void; children: React.ReactNode }) {
  return (
    <View style={{ flex: 1, backgroundColor: '#e9def6' }}>
      {!back && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width="100%" height="100%">
            <Defs><LinearGradient id="welcome" x1="0%" y1="0%" x2="0%" y2="100%">
              <Stop offset="0%" stopColor="#e7dbf5" /><Stop offset="100%" stopColor="#faf5fc" />
            </LinearGradient></Defs>
            <Rect width="100%" height="100%" fill="url(#welcome)" />
          </Svg>
        </View>
      )}
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ flexGrow: 1, width: '100%', maxWidth: 460, alignSelf: 'center',
          justifyContent: 'center', padding: back ? 0 : 24 }}>
        <View style={{ alignItems: 'center', justifyContent: 'center', minHeight: 44, marginBottom: back ? 0 : 34 }}>
          {back && <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={back}
            style={{ position: 'absolute', left: 0, width: 46, alignItems: 'center' }}>
            <Text style={{ fontSize: 32, color: ink }}>‹</Text>
          </Pressable>}
          <Text style={{ fontWeight: '800', letterSpacing: 2, fontSize: back ? 21 : 31, color: purple }}>KOBBI ✿</Text>
        </View>
        <Family compact={!!back} />
        <View style={back ? styles.panel : { marginTop: 30, gap: 10 }}>{children}</View>
      </ScrollView>
    </View>
  );
}

type ActionProps = { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean; testID?: string };
export function Action({ label, onPress, disabled, secondary, testID }: ActionProps) {
  return (
    <Pressable accessibilityRole="button" testID={testID} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.action, secondary && styles.secondary, { opacity: disabled ? 0.55 : pressed ? 0.8 : 1 }]}>
      <Text style={{ fontWeight: '700', fontSize: 14, color: secondary ? purple : 'white' }}>{label}</Text>
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  panel: { flexGrow: 1, backgroundColor: 'white', borderTopLeftRadius: 30, borderTopRightRadius: 30, padding: 20, gap: 12 },
  title: { fontWeight: '700', color: ink, fontSize: 25 },
  headline: { fontWeight: '700', color: ink, fontSize: 29, textAlign: 'center' },
  body: { fontSize: 13, color: '#625970' },
  caption: { color: ink, fontSize: 13, textAlign: 'center', marginTop: 10, marginBottom: 24 },
  action: { backgroundColor: purple, minHeight: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  secondary: { backgroundColor: 'white', borderWidth: 1, borderColor: '#e4dfe7' },
  field: { backgroundColor: 'white', color: ink, borderWidth: 1, borderColor: '#dedbe2', borderRadius: 12, padding: 12, fontSize: 14 },
  link: { color: '#745295', fontWeight: '700', fontSize: 13, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, flexWrap: 'wrap' },
});
