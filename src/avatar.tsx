import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { AvatarCfg } from './types';
import { useTheme } from './ui';

export const SKINS = ['#F6D7C3', '#EBC2A0', '#D9A27A', '#B97A55', '#8D5A3B', '#5E3B27'];
export const HAIR_COLORS = ['#2B1E16', '#5A3A22', '#A0683A', '#D9B26C', '#8C8C8C', '#C2573A'];
export const OUTFIT_COLORS = ['#9EC5AB', '#E8A87C', '#A59BD8', '#7DB3E0', '#E58FA6', '#D9C26C', '#B9AFA4'];
export const HAIRS: AvatarCfg['hair'][] = ['bun', 'fade', 'curls', 'long', 'short', 'bald'];
export const FACIALS: AvatarCfg['facial'][] = ['none', 'stubble', 'mustache', 'beard'];
export const OUTFITS: AvatarCfg['outfit'][] = ['hoodie', 'flannel', 'wrap', 'pajamas', 'babywrap'];

export const defaultAvatar = (seed = 0): AvatarCfg => ({
  skin: SKINS[seed % SKINS.length],
  hair: HAIRS[seed % 5],
  hairColor: HAIR_COLORS[seed % HAIR_COLORS.length],
  facial: 'none',
  glasses: false,
  outfit: 'hoodie',
  outfitColor: OUTFIT_COLORS[seed % OUTFIT_COLORS.length],
});

const ink = '#3B2E25';

/** Soft, rounded, genderless caregiver. `tired` = rough night (pajamas + mug), `asleep` = off duty. */
export function Person({ cfg, size = 72, tired, asleep, label, dim }: { cfg: AvatarCfg; size?: number; tired?: boolean; asleep?: boolean; label?: string; dim?: boolean }) {
  const t = useTheme();
  const outfit = tired ? 'pajamas' : cfg.outfit;
  const h = cfg.hairColor;
  const amber = t.dark;
  const f = (c: string) => (amber ? '#3A2210' : c);
  return (
    <View style={{ alignItems: 'center', opacity: dim ? 0.6 : 1 }}>
      {label ? (
        <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, borderWidth: 1, borderColor: t.border, backgroundColor: t.card, marginBottom: 2 }}>
          <Text style={{ color: t.text, fontSize: 11, fontWeight: '700' }}>{label}</Text>
        </View>
      ) : null}
      <Svg width={size} height={size * 1.15} viewBox="0 0 100 115">
        {/* body */}
        <Path d="M18 115 Q18 72 50 70 Q82 72 82 115 Z" fill={f(cfg.outfitColor)} />
        {outfit === 'hoodie' && <Path d="M36 72 Q50 86 64 72" stroke={f('#ffffff88')} strokeWidth={3} fill="none" />}
        {outfit === 'flannel' && (
          <G stroke={f('#00000033')} strokeWidth={2}>
            <Path d="M30 80 L30 115 M42 74 L42 115 M58 74 L58 115 M70 80 L70 115 M20 92 L80 92 M19 104 L81 104" />
          </G>
        )}
        {outfit === 'wrap' && <Path d="M32 74 L66 112 M68 74 L50 96" stroke={f('#00000030')} strokeWidth={4} />}
        {outfit === 'pajamas' && (
          <G fill={f('#ffffff66')}>
            <Circle cx={34} cy={88} r={3} /><Circle cx={52} cy={98} r={3} /><Circle cx={66} cy={84} r={3} /><Circle cx={40} cy={106} r={3} /><Circle cx={70} cy={104} r={3} />
          </G>
        )}
        {outfit === 'babywrap' && (
          <G>
            <Path d="M24 80 L76 112" stroke={f('#00000030')} strokeWidth={10} />
            <Circle cx={56} cy={90} r={9} fill={f('#F4D5C0')} />
          </G>
        )}
        {/* head */}
        {cfg.hair === 'long' && <Path d="M24 40 Q22 78 34 80 L66 80 Q78 78 76 40 Z" fill={f(h)} />}
        <Circle cx={50} cy={42} r={25} fill={f(cfg.skin)} />
        {/* hair */}
        {cfg.hair === 'bun' && (<G fill={f(h)}><Circle cx={50} cy={12} r={9} /><Path d="M25 40 Q26 16 50 16 Q74 16 75 40 Q64 26 50 26 Q36 26 25 40 Z" /></G>)}
        {cfg.hair === 'fade' && <Path d="M27 34 Q30 17 50 17 Q70 17 73 34 Q62 25 50 25 Q38 25 27 34 Z" fill={f(h)} />}
        {cfg.hair === 'curls' && (<G fill={f(h)}>{[28, 37, 46, 55, 64, 72].map((x, i) => <Circle key={x} cx={x} cy={i % 2 ? 20 : 25} r={8} />)}</G>)}
        {cfg.hair === 'long' && <Path d="M25 40 Q26 16 50 16 Q74 16 75 40 Q60 24 50 30 Q40 24 25 40 Z" fill={f(h)} />}
        {cfg.hair === 'short' && <Path d="M25 38 Q27 15 50 15 Q73 15 75 38 Q70 28 58 27 Q48 22 40 28 Q30 28 25 38 Z" fill={f(h)} />}
        {/* face */}
        {asleep ? (
          <G stroke={amber ? t.text : ink} strokeWidth={2.4} fill="none" strokeLinecap="round"><Path d="M37 44 Q41 47 45 44" /><Path d="M55 44 Q59 47 63 44" /></G>
        ) : (
          <G fill={amber ? t.text : ink}><Circle cx={41} cy={43} r={2.8} /><Circle cx={59} cy={43} r={2.8} /></G>
        )}
        <Path d={tired ? 'M45 55 Q50 53 55 55' : 'M44 53 Q50 58 56 53'} stroke={amber ? t.text : ink} strokeWidth={2.4} fill="none" strokeLinecap="round" />
        {!amber && <G fill="#F29C9C66"><Circle cx={34} cy={51} r={4} /><Circle cx={66} cy={51} r={4} /></G>}
        {cfg.glasses && (
          <G stroke={amber ? t.text : ink} strokeWidth={1.8} fill="none"><Circle cx={41} cy={43} r={7} /><Circle cx={59} cy={43} r={7} /><Path d="M48 43 L52 43" /></G>
        )}
        {cfg.facial === 'stubble' && <G fill={f('#00000025')}><Ellipse cx={50} cy={58} rx={14} ry={7} /></G>}
        {cfg.facial === 'mustache' && <Path d="M41 51 Q50 47 59 51 Q50 50 41 51 Z" fill={f(h)} stroke={f(h)} strokeWidth={2} />}
        {cfg.facial === 'beard' && <Path d="M28 46 Q30 70 50 70 Q70 70 72 46 Q66 60 50 60 Q34 60 28 46 Z" fill={f(h)} />}
        {tired && (
          <G>
            <Rect x={70} y={88} width={14} height={16} rx={3} fill={f('#FFF5E6')} stroke={amber ? t.text : ink} strokeWidth={1.5} />
            <Path d="M84 92 Q90 96 84 100" stroke={amber ? t.text : ink} strokeWidth={1.5} fill="none" />
            <Path d="M74 84 Q76 80 74 76 M80 84 Q82 80 80 76" stroke={amber ? t.sub : '#B9AFA4'} strokeWidth={1.5} fill="none" />
          </G>
        )}
      </Svg>
      {asleep && <Text style={{ position: 'absolute', right: -6, top: label ? 18 : 0, color: t.sub, fontWeight: '800' }}>Zz</Text>}
    </View>
  );
}

/** The shared Baby Avatar. */
export function Baby({ size = 56, sleeping, full, glow, label }: { size?: number; sleeping?: boolean; full?: boolean; glow?: boolean; label?: string }) {
  const t = useTheme();
  const amber = t.dark;
  const f = (c: string) => (amber ? '#3A2210' : c);
  return (
    <View style={{ alignItems: 'center' }}>
      {label ? <Text style={{ color: t.text, fontSize: 11, fontWeight: '700', marginBottom: 2 }}>{label}</Text> : null}
      <Svg width={size} height={size} viewBox="0 0 100 100">
        {glow && <Circle cx={50} cy={50} r={48} fill={amber ? '#5A3008' : '#FFE9A8'} opacity={0.7} />}
        <Path d="M22 100 Q22 66 50 64 Q78 66 78 100 Z" fill={f('#F7E3D3')} />
        <Circle cx={50} cy={44} r={24} fill={f('#F6D7C3')} />
        <Path d="M46 21 Q50 14 54 21" stroke={f('#7A5236')} strokeWidth={2.5} fill="none" />
        {sleeping ? (
          <G stroke={amber ? t.text : ink} strokeWidth={2.4} fill="none" strokeLinecap="round"><Path d="M38 45 Q42 48 46 45" /><Path d="M54 45 Q58 48 62 45" /></G>
        ) : (
          <G fill={amber ? t.text : ink}><Circle cx={42} cy={44} r={2.8} /><Circle cx={58} cy={44} r={2.8} /></G>
        )}
        <Path d={full ? 'M43 53 Q50 60 57 53' : 'M46 54 Q50 57 54 54'} stroke={amber ? t.text : ink} strokeWidth={2.2} fill="none" strokeLinecap="round" />
        {!amber && <G fill="#F29C9C77"><Circle cx={35} cy={52} r={4} /><Circle cx={65} cy={52} r={4} /></G>}
        {full && <Ellipse cx={50} cy={84} rx={13} ry={9} fill={f('#FBEFE6')} />}
      </Svg>
    </View>
  );
}
