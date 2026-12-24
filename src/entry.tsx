import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

const purple = '#8465b1';
const ink = '#392d4b';
const edge = '#e6dded';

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

type EntryProps = { back?: () => void; more?: () => void; children: React.ReactNode };
export function Entry({ back, more, children }: EntryProps) {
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
        {desktop && <View accessible={false} aria-hidden style={styles.status}>
          <Text style={styles.statusText}>9:41</Text>
          <Text style={styles.statusText}><Text style={{fontSize: 9}}>Synced</Text> ▂▅▇  92%</Text>
        </View>}
        <View style={[{flex: 1, backgroundColor: '#e8def6'}, !back && Platform.OS === 'web' && styles.gradient]}>
          {!back && Platform.OS !== 'web' && <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width="100%" height="100%">
              <Defs><LinearGradient id="welcome" x1="0%" y1="10%" x2="100%" y2="90%">
                <Stop offset="0%" stopColor="#e5d9f5" /><Stop offset="100%" stopColor="#f9f5fc" />
              </LinearGradient></Defs>
              <Rect width="100%" height="100%" fill="url(#welcome)" />
            </Svg>
          </View>}
          <ScrollView nativeID="kobbi-entry" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
            contentContainerStyle={back ? {flexGrow: 1, paddingTop: 12} : styles.center}>
            {back && <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={8} onPress={back}
              style={{ position:'absolute', top:8, left:12, width:22, zIndex:1 }}>
              <Text style={{ fontSize:30, lineHeight:36, textAlign:'center', color:ink }}>‹</Text>
            </Pressable>}
            <Text onLongPress={more} accessibilityHint={more ? 'Long press for more options' : undefined}
              style={[styles.brand, back && {fontSize:21,lineHeight:24}]}>KOBBI ✿</Text>
            <Family compact={!!back} />
            {back ? <View style={styles.panel}>{children}</View> : children}
          </ScrollView>
        </View>
      </View>
    </View>
  );
}

export function Input({label, ...props}: React.ComponentProps<typeof TextInput> & {label:string}) {
  const [show,setShow] = useState(false);
  return <View style={{gap:5}}>
    <Text style={styles.label}>{label}</Text>
    <TextInput {...props} accessibilityLabel={label} style={[styles.field, props.secureTextEntry && {paddingRight:55}]}
      placeholderTextColor="#757575" secureTextEntry={props.secureTextEntry && !show} />
    {props.secureTextEntry && <Text accessibilityRole="button" onPress={()=>setShow(!show)}
      style={[styles.link,{position:'absolute',right:10,bottom:12,fontSize:13}]}>{show?'Hide':'Show'}</Text>}
  </View>;
}

type ActionProps = { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean; testID?: string };
export function Action({ label, onPress, disabled, secondary, testID }: ActionProps) {
  return (
    <Pressable accessibilityRole="button" testID={testID} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.action, secondary && styles.secondary, { opacity: pressed && !disabled ? 0.8 : 1 }]}>
      <Text style={{ fontWeight: '700', fontSize: 13, color: secondary ? purple : 'white' }}>{label}</Text>
    </Pressable>
  );
}


export const styles = StyleSheet.create({
  canvas: { alignItems:'center', justifyContent:'center', backgroundColor:'#ede7f4',
    ...Platform.select({web:{backgroundImage:'radial-gradient(at 10% 5%, #f9f6ff, #ede7f4 55%, #e5daef)'} as object}) },
  frame: { width:405, height:720, backgroundColor:'#fcfaff', borderColor:'#cdbdde', borderWidth:1,
    boxShadow:'0px 25px 70px rgba(52,39,70,0.2)' },
  status: {height:27, paddingHorizontal:18, flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  statusText: { fontSize:11, fontWeight:'700', color:'#332845' },
  gradient: { backgroundColor:'#e5d9f5', ...Platform.select({web:{backgroundImage:'linear-gradient(160deg, #e5d9f5, #f9f5fc)'} as object}) },
  center: {flexGrow:1, justifyContent:'center', padding:24},
  brand: {fontWeight:'900',letterSpacing:2,fontSize:31,lineHeight:37,color:purple,textAlign:'center'},
  panel: {flexGrow:1, backgroundColor:'white',borderTopLeftRadius:28,borderTopRightRadius:28,padding:20,paddingBottom:24},
  title: {fontWeight:'700', color:'#30283d', fontSize:25,lineHeight:29,marginBottom:5},
  headline: {fontWeight:'700', color:ink,fontSize:29,lineHeight:33.35,textAlign:'center'},
  body: {fontSize:11,lineHeight:16,color:'#7d728d',marginBottom:15},
  label: {fontSize:11,fontWeight:'700',lineHeight:12,color:'#7d728d'},
  caption: {color:ink,fontSize:13,lineHeight:15,textAlign:'center',marginTop:18,marginBottom:36},
  action: {backgroundColor:purple,minHeight:38,borderRadius:12,alignItems:'center',justifyContent:'center'},
  secondary: {backgroundColor:'white',borderWidth:1,borderColor:edge},
  field: {backgroundColor:'white',color:'#332845',borderWidth:1,borderColor:edge,borderRadius:11,paddingHorizontal:11,
    paddingVertical:0,height:39,fontSize:13,fontWeight:'700'},
  link: {color:purple,fontWeight:'600',fontSize:12,lineHeight:15,textAlign:'center'},
  row: {flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8},
  rule: {flex:1,height:1,backgroundColor:edge},
  small: {fontSize:10,lineHeight:15,color:'#30283d'},
  legal: {fontSize:10,lineHeight:15,color:purple,fontWeight:'600'},
});
