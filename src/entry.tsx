import React, { useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { ART } from './avatar';
import { useKobbi } from './store';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

export const LOOKS = {
  purple: { main: '#8465b1', link: '#7352a3', ink: '#392d4b', sub: '#6d617e', edge: '#e6dded', panel: '#ffffff', head: '#e8def6', from: '#e5d9f5', to: '#f9f5fc', canvas: '#ede7f4', soft: '#eee5f6' },
  kobbi: { main: '#3F3127', link: '#855425', ink: '#3F3127', sub: '#75655a', edge: '#E6D9C6', panel: '#FFFBF5', head: '#EFE6D8', from: '#F7F1E8', to: '#FFFBF5', canvas: '#EFE6D8', soft: '#EFE6D8' },
};
type Look = (typeof LOOKS)['purple'];

/** Colours and styles for the look chosen in Appearance. */
export function useEntry() {
  const key = useKobbi().settings.entryLook === 'kobbi' ? 'kobbi' : 'purple';
  return { key, look: LOOKS[key], styles: SHEETS[key] };
}

function Characters({ compact }: { compact: boolean }) {
  const h = compact ? 120 : 170;
  return (
    <View accessibilityLabel="Family illustration" style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-end', marginVertical: compact ? 2 : 20 }}>
      <Image source={ART.mama.src} style={{ width: h * ART.mama.ratio, height: h }} resizeMode="contain" />
      <Image source={ART.baby.src} style={{ width: h * 0.45 * ART.baby.ratio, height: h * 0.45, marginLeft: -18, marginBottom: h * 0.12 }} resizeMode="contain" />
      <Image source={ART.dada.src} style={{ width: h * ART.dada.ratio, height: h }} resizeMode="contain" />
    </View>
  );
}

function Family({ compact }: { compact: boolean }) {
  return (
    <View style={compact ? { height: 125, marginHorizontal: 24 } : { aspectRatio: 340 / 150, width: '100%', marginVertical: 33 }}>
      <Svg width="100%" height="100%" viewBox="0 0 340 150" accessibilityLabel="Family illustration">
        <Ellipse cx={170} cy={137} rx={115} ry={8} fill="#c8b7e3" opacity={0.5} />
        <G fill="#fff" opacity={0.7}>
          <Circle cx={48} cy={40} r={12} /><Circle cx={290} cy={28} r={9} />
          <Path d="M40 90q-20-25-32 0 15 22 32 0M300 80q20-25 32 0-15 22-32 0" />
        </G>
        <Rect x={68} y={70} width={86} height={65} rx={30} fill="#9275bc" />
        <Circle cx={111} cy={49} r={35} fill="#59434b" />
        <Circle cx={111} cy={55} r={27} fill="#e8b79b" />
        <Path fill="#59434b" d="M83 48q12-36 56-12l-2 12q-26-14-54 0" />
        <Rect x={187} y={70} width={86} height={65} rx={30} fill="#8eb9a9" />
        <Circle cx={230} cy={49} r={35} fill="#443d49" />
        <Circle cx={230} cy={55} r={27} fill="#edc3a5" />
        <Path fill="#443d49" d="M203 44q4-35 53-18l4 19q-24-12-57-1" />
        <Rect x={137} y={97} width={66} height={43} rx={22} fill="#f3ce83" />
        <Circle cx={170} cy={89} r={24} fill="#f2c9ad" />
        <Path d="M163 66q10-14 15 1" fill="none" stroke="#72534b" strokeWidth={4} strokeLinecap="round" />
        <G fill="#473849">
          {[102,120,221,239,163,177].map((x,i) => <Circle key={x} cx={x} cy={i < 4 ? 55 : 89} r={2.5} />)}
        </G>
        <Path d="M106 65q5 5 10 0M225 65q5 5 10 0M166 98q4 4 8 0" fill="none" stroke="#a75f65" strokeWidth={2} strokeLinecap="round" />
      </Svg>
    </View>
  );
}

type EntryProps = { back?: () => void; children: React.ReactNode };
export function Entry({ back, children }: EntryProps) {
  const { key, look, styles } = useEntry();
  const { width, height } = useWindowDimensions();
  React.useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const css = document.createElement('style');
    css.textContent = '#kobbi-entry { scrollbar-width: thin; }';
    document.head.appendChild(css);
    return () => { css.remove(); };
  }, []);
  const desktop = Platform.OS === 'web' && width > 480 && height >= 720;
  return (
    <View style={[{flex: 1}, desktop && styles.canvas]}>
      <View style={desktop ? styles.frame : {flex: 1}}>
        <View style={[{flex: 1, backgroundColor: look.head}, !back && Platform.OS === 'web' && styles.gradient]}>
          {!back && Platform.OS !== 'web' && <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width="100%" height="100%">
              <Defs><LinearGradient id="welcome" x1="0%" y1="10%" x2="100%" y2="90%">
                <Stop offset="0%" stopColor={look.from} /><Stop offset="100%" stopColor={look.to} />
              </LinearGradient></Defs>
              <Rect width="100%" height="100%" fill="url(#welcome)" />
            </Svg>
          </View>}
          <ScrollView nativeID="kobbi-entry" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
            contentContainerStyle={back ? {flexGrow: 1, paddingTop: 12} : styles.center}>
            {back && <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={8} onPress={back}
              style={{ position:'absolute', top:4, left:4, width:44, height:44, justifyContent:'center', zIndex:1 }}>
              <Text style={{ fontSize:30, lineHeight:36, textAlign:'center', color:look.ink }}>‹</Text>
            </Pressable>}
            <Text style={[styles.brand, back && {fontSize:21,lineHeight:24}]}>KOBBI ✿</Text>
            {key === 'kobbi' ? <Characters compact={!!back} /> : <Family compact={!!back} />}
            {back ? <View style={styles.panel}>{children}</View> : children}
          </ScrollView>
        </View>
      </View>
    </View>
  );
}

export function Input({label, ...props}: React.ComponentProps<typeof TextInput> & {label:string}) {
  const { styles } = useEntry();
  const [show,setShow] = useState(false);
  return <View style={{gap:5}}>
    <Text style={styles.label}>{label}</Text>
    <TextInput {...props} accessibilityLabel={label} style={[styles.field, props.secureTextEntry && {paddingRight:66}]}
      placeholderTextColor="#757575" secureTextEntry={props.secureTextEntry && !show} />
    {props.secureTextEntry && <Text accessibilityRole="button" onPress={()=>setShow(!show)}
      style={[styles.link,{position:'absolute',right:0,bottom:0,paddingHorizontal:14,lineHeight:46}]}>{show?'Hide':'Show'}</Text>}
  </View>;
}

type ActionProps = { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean; testID?: string };
export function Action({ label, onPress, disabled, secondary, testID }: ActionProps) {
  const { look, styles } = useEntry();
  return (
    <Pressable accessibilityRole="button" testID={testID} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.action, secondary && styles.secondary, { opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}>
      <Text style={{ fontWeight: '700', fontSize: 16, color: secondary ? look.link : 'white' }}>{label}</Text>
    </Pressable>
  );
}


const sheet = (c: Look) => StyleSheet.create({
  canvas: { alignItems:'center', justifyContent:'center', backgroundColor:c.canvas },
  frame: { width:420, height:'94%', maxHeight:860, borderRadius:28, overflow:'hidden', borderColor:c.edge, borderWidth:1,
    boxShadow:'0px 25px 70px rgba(52,39,70,0.18)' },
  gradient: { backgroundColor:c.from, ...Platform.select({web:{backgroundImage:`linear-gradient(160deg, ${c.from}, ${c.to})`} as object}) },
  center: {flexGrow:1, justifyContent:'center', padding:24},
  brand: {fontWeight:'900',letterSpacing:2,fontSize:31,lineHeight:37,color:c.main,textAlign:'center'},
  panel: {flexGrow:1, backgroundColor:c.panel,borderTopLeftRadius:28,borderTopRightRadius:28,padding:20,paddingBottom:24},
  title: {fontWeight:'700', color:c.ink, fontSize:25,lineHeight:30,marginBottom:5},
  headline: {fontWeight:'700', color:c.ink,fontSize:29,lineHeight:34,textAlign:'center'},
  body: {fontSize:15,lineHeight:21,color:c.sub,marginBottom:15},
  label: {fontSize:14,fontWeight:'700',lineHeight:18,color:c.sub},
  caption: {color:c.ink,fontSize:15,lineHeight:21,textAlign:'center',marginTop:12,marginBottom:24},
  action: {backgroundColor:c.main,minHeight:46,borderRadius:14,alignItems:'center',justifyContent:'center',paddingHorizontal:10},
  secondary: {backgroundColor:c.panel,borderWidth:1,borderColor:c.edge},
  field: {backgroundColor:'white',color:c.ink,borderWidth:1,borderColor:c.edge,borderRadius:12,paddingHorizontal:12,
    paddingVertical:0,height:46,fontSize:16,fontWeight:'600'},
  link: {color:c.link,fontWeight:'700',fontSize:14,lineHeight:32,textAlign:'center'},
  row: {flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8},
  rule: {flex:1,height:1,backgroundColor:c.edge},
  small: {fontSize:14,lineHeight:30,color:c.ink},
  legal: {fontSize:14,lineHeight:30,color:c.link,fontWeight:'600'},
});
const SHEETS = { purple: sheet(LOOKS.purple), kobbi: sheet(LOOKS.kobbi) };
