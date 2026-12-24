import React, { useEffect, useRef, useState } from 'react';
import { Image, Linking, Platform, Pressable, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { cloud, useKobbi } from './store';
import { useNav, Page } from './nav';
import { Btn, Card, Chip, DateTimeSheet, Field, Link, ListRow, MonthGrid, Row, Seg, Sheet, T, fmtDate, useTheme } from './ui';
import { AVATAR_COLORS, LABELS } from './theme';
import { Action, Entry, Input, styles as entry } from './entry';
import { ART } from './avatar';
import { savePhoto } from './photos';
import { DEV_MODE } from './config';
import { autoBackup } from './backup';
import * as AppleAuthentication from 'expo-apple-authentication';
import { Provider, apple, appleNativeAvailable, oauth, socialError } from './social';

const TERMS_URL = 'https://kobbi-five.vercel.app/terms.html';
const PRIVACY_URL = 'https://kobbi-five.vercel.app/privacy.html';

function Progress({ step, of }: { step: number; of: number }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 6, marginBottom: 6 }} accessibilityLabel={`Step ${step} of ${of}`}>
      {Array.from({ length: of }, (_, i) => (
        <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i < step ? t.ink : t.border }} />
      ))}
    </View>
  );
}

function Hero({ size = 170 }: { size?: number }) {
  return (
    <Row style={{ justifyContent: 'center', alignItems: 'flex-end', gap: 0, marginVertical: 8 }}>
      <Image source={ART.mama.src} style={{ width: size * ART.mama.ratio, height: size }} resizeMode="contain" />
      <Image source={ART.baby.src} style={{ width: size * 0.45 * ART.baby.ratio, height: size * 0.45, marginLeft: -18, marginBottom: 20 }} resizeMode="contain" />
      <Image source={ART.dada.src} style={{ width: size * ART.dada.ratio, height: size }} resizeMode="contain" />
    </Row>
  );
}

const mask = (e: string) => e.replace(/^(.)(.*)(@.*)$/, (_, a, b, c) => a + '•'.repeat(Math.min(3, b.length)) + c);
export const codeFromText = (x: string) => {
  const m = x.match(/[?&]join=([A-Za-z0-9]{6})/) ?? x.match(/\b([A-Za-z0-9]{6})\b/);
  return m ? m[1].toUpperCase() : x.trim().toUpperCase();
};
/** A join code passed in a link (?join=ABC123). */
export function linkJoinCode() {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const m = window.location.search.match(/[?&]join=([A-Za-z0-9]{6})/);
    return m ? m[1].toUpperCase() : null;
  }
  return null;
}

/** Continue with Apple / Google. link=true adds it to the current guest account. */
function SocialButtons({ link, onDone, blocked }: { blocked?: boolean; link?: boolean; onDone?: () => void }) {
  const k = useKobbi();
  const [busy, setBusy] = useState<Provider | null>(null);
  const [native, setNative] = useState(false);
  useEffect(() => {
    appleNativeAvailable().then(setNative);
  }, []);
  const go = async (p: Provider) => {
    setBusy(p);
    try {
      const r = p === 'apple' ? await apple(!!link) : await oauth('google', { link });
      if (r.ok && Platform.OS !== 'web') {
        await k.refresh();
        onDone?.();
      }
    } catch (e) {
      k.say(socialError(e, p));
    } finally {
      setBusy(null);
    }
  };
  if (!cloud) return null;
  if (!link) return (
    <>
      <View style={{ flex: 1 }} pointerEvents={blocked || busy ? 'none' : 'auto'}>
        {native && !blocked ? (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
            cornerRadius={13} style={{ width: '100%', height: 44 }}
            onPress={() => !busy && go('apple')} />
        ) : <Action secondary label="● Apple" testID="apple-signin" disabled={blocked || !!busy} onPress={() => go('apple')} />}
      </View>
      <View style={{ flex: 1 }}>
        <Action secondary label="G Google" testID="google-signin" disabled={blocked || !!busy} onPress={() => go('google')} />
      </View>
    </>
  );
  return (
    <>
      {native ? (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={14}
          style={{ width: '100%', height: 48 }}
          onPress={() => !busy && go('apple')}
        />
      ) : (
        <Btn testID="apple-signin" label={busy === 'apple' ? 'Opening Apple…' : ' Continue with Apple'} kind="ghost" disabled={!!busy} onPress={() => go('apple')} />
      )}
      <Btn testID="google-signin" label={busy === 'google' ? 'Opening Google…' : 'Continue with Google'} kind="ghost" disabled={!!busy} onPress={() => go('google')} />
    </>
  );
}

type Step = 'welcome' | 'account' | 'verify' | 'family' | 'baby' | 'join';

/** Everything before the family is ready: welcome, account, family setup. */
export function Onboarding() {
  const k = useKobbi();
  const signedIn = !!k.user;
  const [step, setStep] = useState<Step>(signedIn ? 'family' : 'welcome');
  const [showDev, setShowDev] = useState(false);
  const [password,setPassword] = useState('');
  const [confirm,setConfirm] = useState('');
  const [reset,setReset] = useState<'email' | 'code' | null>(null);
  const [token,setToken] = useState('');
  const clear = () => { setPassword(''); setConfirm(''); setToken(''); setReset(null); };
  const [agreed, setAgreed] = useState(false);
  const [devBusy, setDevBusy] = useState(false);
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [email, setEmail] = useState('');
  const [label, setLabel] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const joinCode = useRef(linkJoinCode());

  useEffect(() => {
    if (!signedIn && (step === 'family' || step === 'baby' || step === 'join')) setStep('welcome');
  }, [signedIn]);
  useEffect(() => {
    if (signedIn && (step === 'welcome' || step === 'account' || step === 'verify')) setStep('family');
  }, [signedIn]);

  if (k.joinPending) return <Waiting />;


  if (step === 'welcome')
    return (
      <Entry more={() => setShowDev(!showDev)}>
        <Text accessibilityRole="header" style={entry.headline}>{'Every little moment,\ntogether.'}</Text>
        <Text style={entry.caption}>A shared space for your growing family.</Text>
        <View style={{gap:9}}>
        <Action testID="get-started" label="Create account" onPress={() => { setMode('signup'); setStep('account'); }} />
        <Action secondary label="Log in" onPress={() => { setMode('login'); setStep('account'); }} />
        </View>
        {showDev && cloud && <Action secondary label="Log in with email code" onPress={()=>{ setMode('login'); setStep('account'); }} />}
        {showDev && cloud && <Action secondary label="Try first as a guest" onPress={() => k.continueAsGuest()} />}
        {DEV_MODE && showDev ? (
          <Card>
            <T bold>🛠 Developer access</T>
            <T sub size={13}>Skip login. Makes a test family with sample records and turns on every feature, including the Parent Village.</T>
            <Btn testID="dev-start" label={devBusy ? 'Setting up…' : 'Developer quick start'} kind="accent" disabled={devBusy} onPress={async () => { setDevBusy(true); await k.devStart(true); setDevBusy(false); }} />
            <Link label="Start empty (no sample data)" onPress={async () => { setDevBusy(true); await k.devStart(false); setDevBusy(false); }} />
          </Card>
        ) : null}
      </Entry>
    );

  if (step === 'account') {
    const signup = mode === 'signup';
    const validEmail = /^\S+@\S+\.\S+$/.test(email.trim());
    const submit = async () => {
      if (!validEmail) return k.say('Enter a valid email address.');
      if (signup && !name.trim()) return k.say('Enter your name.');
      if (signup && !agreed) return k.say('Please review and accept the terms.');
      if (!password || (signup && password.length < 8)) return k.say(signup ? 'Use at least 8 characters.' : 'Enter your password.');
      if (signup && password !== confirm) return k.say('Passwords do not match.');
      setBusy(true);
      try {
        const result = await k.passwordAuth(email, password, signup, name);
        if (result) clear();
        if (result === 'verify') setStep('verify');
      } finally { setBusy(false); }
    };
    const requestCode = async (recover: boolean) => {
      if (!validEmail) return k.say('Enter a valid email address.');
      setBusy(true);
      try {
        if (await k.sendCode(email, 'login')) {
          if (recover) setReset('code');
          else { clear(); setStep('verify'); }
        }
      } finally { setBusy(false); }
    };
    const legal = <>
      <Text accessibilityRole="link" style={[entry.legal,!signup && {fontWeight:'500'}]} onPress={() => Linking.openURL(TERMS_URL)}>Terms of Use</Text>
      <Text style={entry.small}>{signup ? 'and' : '·'}</Text>
      <Text accessibilityRole="link" style={[entry.legal,!signup && {fontWeight:'500'}]} onPress={() => Linking.openURL(PRIVACY_URL)}>Privacy Policy</Text>
    </>;
    const emailInput = <Input label="Email address" testID="email" placeholder="you@example.com" value={email}
      editable={!busy} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />;
    return (
      <Entry back={() => { if (!busy) { clear(); setStep('welcome'); } }}>
        <Text accessibilityRole="header" style={entry.title}>{signup ? 'Create your account' : 'Welcome back!'}</Text>
        <Text style={entry.body}>{signup ? 'One personal account for every caregiver.' : 'Log in to your family’s care space.'}</Text>
        <View style={{gap:10}}>
          {signup && <Input label="Full name" placeholder="Your name" autoComplete="name" value={name} onChangeText={setName} />}
          {emailInput}
          <Input label="Password" placeholder={signup ? 'At least 8 characters' : 'Enter password'} secureTextEntry
            autoComplete={signup ? 'new-password' : 'current-password'} value={password} onChangeText={setPassword} />
          {signup ? <>
            <Input label="Confirm password" placeholder="Re-enter password" secureTextEntry autoComplete="new-password"
              value={confirm} onChangeText={setConfirm} />
            <View style={[entry.row,{justifyContent:'flex-start',gap:3,minHeight:19,flexWrap:'wrap'}]}>
              <Pressable accessibilityRole="checkbox" accessibilityState={{checked:agreed}} onPress={()=>setAgreed(!agreed)}
                style={[entry.row,{gap:5,paddingLeft:4}]} hitSlop={4}>
                <Text style={{width:13,height:13,borderRadius:2,borderWidth:1,borderColor:'#777',fontSize:11,lineHeight:11,textAlign:'center',color:'#655770'}}>{agreed?'✓':''}</Text>
                <Text style={entry.small}>I agree to the</Text>
              </Pressable>
              {legal}<Text style={entry.small}>.</Text>
            </View>
          </> : <Text accessibilityRole="button" style={[entry.link,{alignSelf:'flex-end',lineHeight:14}]}
            onPress={()=>{if(!busy){clear();setReset('email');}}}>Forgot password?</Text>}
          {!signup && !password && validEmail && !showDev && <Text accessibilityRole="button" style={entry.link} onPress={()=>{if(!busy) requestCode(false);}}>Log in with email code</Text>}
          <Action testID="password-auth" label={busy ? 'Please wait…' : signup ? 'Create account' : 'Log in'} disabled={busy} onPress={submit} />
          {cloud && <>
            <View style={entry.row}><View style={entry.rule}/><Text style={[entry.label,{fontWeight:'400'}]}>or continue with</Text><View style={entry.rule}/></View>
            <View style={entry.row}><SocialButtons blocked={busy || (signup && !agreed)} /></View>
          </>}
          <View style={[entry.row,{gap:3}]}>
            <Text style={{fontSize:12,color:'#30283d'}}>{signup ? 'Already have an account?' : 'New to KOBBI?'}</Text>
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => {clear();setMode(signup ? 'login' : 'signup');}}>
              <Text style={[entry.link,{lineHeight:14}]}>{signup ? 'Log in' : 'Create account'}</Text>
            </Pressable>
          </View>
          {!signup && <View style={[entry.row,{gap:4}]}>{legal}</View>}
          {!signup && showDev && <Action secondary testID="send-code" label="Log in with email code" disabled={busy} onPress={()=>requestCode(false)} />}
        </View>
        {reset && <View style={{position:'absolute',top:-161,left:0,right:0,bottom:0,backgroundColor:'#30283d90',justifyContent:'center',padding:14,paddingBottom:41}}>
          <View style={{backgroundColor:'#fcfaff',padding:16,borderRadius:20,gap:10}}>
            <View style={[entry.row,{justifyContent:'space-between'}]}>
              <Text style={[entry.title,{fontSize:18}]}>Reset password</Text>
              <Pressable accessibilityLabel="Close" accessibilityRole="button" disabled={busy} onPress={clear}>
                <Text style={{fontSize:20,lineHeight:30,width:30,textAlign:'center',backgroundColor:'#eee5f6',borderRadius:8}}>×</Text>
              </Pressable>
            </View>
            {reset === 'email' ? <>
              <Input label="Email" value={email} editable={!busy} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
              <Action label="Send reset code" disabled={busy} onPress={()=>requestCode(true)} />

            </> : <>
              <Input label="Code from your email" value={token} onChangeText={setToken} keyboardType="number-pad" autoComplete="one-time-code" />
              <Input label="New password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
              <Action label="Reset password" disabled={busy || token.length < 6 || password.length < 8} onPress={async()=>{
                setBusy(true);
                try { await k.recoverPassword(email,token,password); } finally { setBusy(false); }
              }} />
            </>}
          </View>
        </View>}
      </Entry>
    );
  }

  if (step === 'verify') return <Verify email={email} mode={mode} onBack={() => setStep('account')} />;

  if (step === 'family')
    return (
      <Page>
        <Progress step={4} of={4} />
        <T bold size={26}>Your family</T>
        <T bold>Who are you to baby?</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {LABELS.map((l) => <Chip key={l} label={l} on={label === l} onPress={() => setLabel(l)} />)}
        </View>
        {label ? <T sub size={13}>Selected · {label} · You can change this later</T> : null}
        <Field testID="your-name" label="Your first name" placeholder="e.g. Daniel" value={name} onChangeText={setName} />
        <T sub size={12}>Your relationship personalises greetings. Access is granted separately by a family admin.</T>
        <Btn testID="create-family" label="Create a family" disabled={!label || !name.trim()} onPress={() => setStep('baby')} />
        <Btn testID="join-family" label="Join a family" kind="ghost" disabled={!label || !name.trim()} onPress={() => setStep('join')} />
        <Link label="Log out" onPress={() => k.signOut()} />
      </Page>
    );

  if (step === 'baby') return <AddBaby name={name.trim()} label={label} onBack={() => setStep('family')} />;
  return <JoinFamily name={name.trim()} label={label} initial={joinCode.current} onBack={() => setStep('family')} />;
}

function Verify({ email, mode, onBack, link }: { email: string; mode: 'signup' | 'login' | 'link'; onBack: () => void; link?: boolean }) {
  const k = useKobbi();
  const t = useTheme();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(45);
  const input = useRef<any>(null);
  useEffect(() => {
    const id = setInterval(() => setWait((w) => Math.max(0, w - 1)), 1000);
    return () => clearInterval(id);
  }, []);
  const verify = async (c = code) => {
    if (c.length < 6) return;
    setBusy(true);
    await k.verifyCode(email, c, mode);
    setBusy(false);
  };
  return (
    <Page>
      <T bold size={26}>Verify your email</T>
      <T bold>Check your inbox</T>
      <T sub>Sent to {mask(email)}</T>
      <T>Enter the six-digit code</T>
      <Pressable onPress={() => input.current?.focus()} style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
        {Array.from({ length: 6 }, (_, i) => (
          <View key={i} style={{ width: 46, height: 56, borderRadius: 12, borderWidth: 1.5, borderColor: i === code.length ? t.ink : t.border, backgroundColor: t.card, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: t.text, fontSize: 24, fontWeight: '800' }}>{code[i] ?? ''}</Text>
          </View>
        ))}
      </Pressable>
      <TextInput
        testID="otp"
        ref={input}
        autoFocus
        value={code}
        onChangeText={(x) => {
          const c = x.replace(/\D/g, '').slice(0, 8);
          setCode(c);
          if (c.length === 6) verify(c);
        }}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        style={{ position: 'absolute', opacity: 0, height: 1, width: 1 }}
      />
      <T sub size={13} center>Use the latest code only.</T>
      <T sub size={12} center>Email shows a “Confirm” link instead of a code? Tap it on this phone — it signs you in on the Kobbi web app.</T>
      <Btn testID="verify" label={busy ? 'Checking…' : 'Verify email'} disabled={busy || code.length < 6} onPress={() => verify()} />
      <Row style={{ justifyContent: 'center', gap: 20 }}>
        <Link label={wait ? `Resend code (${wait}s)` : 'Resend code'} onPress={async () => {
          if (wait) return;
          const ok = mode === 'link' ? await k.linkEmail(email) : await k.sendCode(email, mode === 'login' ? 'login' : 'signup');
          if (ok) {
            setWait(60);
            k.say('A new code is on its way');
          }
        }} />
        <Link label="Change email" onPress={onBack} />
      </Row>
    </Page>
  );
}
export { Verify };

function AddBaby({ name, label, onBack }: { name: string; label: string; onBack: () => void }) {
  const k = useKobbi();
  const nav = useNav();
  const [baby, setBaby] = useState('');
  const [birth, setBirth] = useState<Date | null>(null);
  const [sex, setSex] = useState<'male' | 'female' | null>(null);
  const [weight, setWeight] = useState('');
  const [length, setLength] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [cal, setCal] = useState(false);
  const [month, setMonth] = useState(new Date());
  const [busy, setBusy] = useState(false);
  const w = weight ? Number(weight.replace(',', '.')) : null;
  const l = length ? Number(length.replace(',', '.')) : null;
  const bad = (w !== null && (isNaN(w) || w < 0.3 || w > 8)) || (l !== null && (isNaN(l) || l < 20 || l > 70));
  return (
    <Page>
      <T bold size={26}>Add your baby</T>
      <Field testID="baby-name" label="Baby's name or nickname" placeholder="e.g. Noah" value={baby} onChangeText={setBaby} />
      <ListRow testID="dob" title="Date of birth" sub={birth ? fmtDate(birth) : 'Choose a date'} onPress={() => setCal(true)} />
      <T sub size={13}>Sex at birth · optional, used only for WHO growth charts</T>
      <Row>
        <Chip label="Boy" on={sex === 'male'} onPress={() => setSex(sex === 'male' ? null : 'male')} />
        <Chip label="Girl" on={sex === 'female'} onPress={() => setSex(sex === 'female' ? null : 'female')} />
      </Row>
      <Field label="Birth weight · Optional" placeholder="Add weight in kg, e.g. 3.2" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" />
      <Field label="Birth length · Optional" placeholder="Add length in cm, e.g. 50" value={length} onChangeText={setLength} keyboardType="decimal-pad" />
      {bad ? <T sub size={13}>Check the numbers: weight in kg (e.g. 3.2), length in cm (e.g. 50).</T> : null}
      <Row>
        {photo ? <Image source={{ uri: photo }} style={{ width: 64, height: 64, borderRadius: 32 }} /> : null}
        <Btn kind="soft" label={photo ? 'Change photo' : 'Add a profile photo'} style={{ flex: 1 }} onPress={async () => {
          const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, allowsEditing: true, aspect: [1, 1] });
          if (!r.canceled) setPhoto(r.assets[0].uri);
        }} />
      </Row>
      <Btn
        testID="save-baby"
        label={busy ? 'Saving…' : 'Save baby profile'}
        disabled={busy || !baby.trim() || !birth || bad}
        onPress={async () => {
          setBusy(true);
          const b = birth!;
          const iso = `${b.getFullYear()}-${String(b.getMonth() + 1).padStart(2, '0')}-${String(b.getDate()).padStart(2, '0')}`;
          const ok = await k.createFamily({ babyName: baby.trim(), birth: iso, sex, weight: w, length: l, name, label, color: AVATAR_COLORS[LABELS.indexOf(label) % AVATAR_COLORS.length] });
          setBusy(false);
          if (ok) nav.push('setupComplete', { photo });
        }}
      />
      <Link label="‹ Back" onPress={onBack} />
      <Sheet visible={cal} title="Date of birth" onClose={() => setCal(false)}>
        <MonthGrid month={month} onMonth={setMonth} selected={birth} onSelect={(d) => {
          const sixYears = Date.now() - 6 * 365.25 * 86400000;
          if (d.getTime() < sixYears) return k.say('Kobbi is for babies and toddlers under 6.');
          setBirth(d);
          setCal(false);
        }} />
        <T sub size={12} center>Tap ‹ to go back a month.</T>
      </Sheet>
    </Page>
  );
}

function JoinFamily({ name, label, initial, onBack }: { name: string; label: string; initial: string | null; onBack: () => void }) {
  const k = useKobbi();
  const [how, setHow] = useState<'scan' | 'code'>(initial ? 'code' : 'code');
  const [code, setCode] = useState(initial ?? '');
  const [prev, setPrev] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const check = async (c = code) => {
    const cc = codeFromText(c);
    if (cc.length !== 6) return;
    setCode(cc);
    setBusy(true);
    setPrev(await k.previewInvite(cc));
    setBusy(false);
  };
  useEffect(() => {
    if (initial) check(initial);
  }, []);
  return (
    <Page>
      <T bold size={26}>Join a family</T>
      <Seg options={[['scan', 'Scan QR code'], ['code', 'Enter code']]} value={how} onChange={(x) => { setHow(x); setPrev(null); }} />
      {how === 'scan' ? (
        <QrScanner onCode={(x) => { setHow('code'); check(x); }} />
      ) : (
        <>
          <Field testID="join-code" label="Invitation code" placeholder="6 characters" autoCapitalize="characters" maxLength={40} value={code} onChangeText={(x) => { setCode(x); setPrev(null); }} />
          <Btn testID="check-code" label={busy ? 'Checking…' : 'Check invitation'} kind="soft" disabled={busy || codeFromText(code).length !== 6} onPress={() => check()} />
        </>
      )}
      {prev ? (
        prev.ok ? (
          <Card>
            <T bold size={18}>Invitation from {prev.from_label}</T>
            <T sub>No baby details until approved</T>
            <T bold>Proposed access</T>
            <T>{prev.role === 'view' ? 'View only' : 'Caregiver · can log care'}{prev.camera ? ' · Camera access' : ' · No camera or private notes'}</T>
            <T sub size={12}>Only accept invitations you expected. An admin must approve your request before you see anything.</T>
            <Row>
              <Btn label="Decline" kind="ghost" style={{ flex: 1 }} onPress={() => { setPrev(null); setCode(''); }} />
              <Btn testID="request-access" label="Request access" style={{ flex: 1 }} disabled={busy} onPress={async () => {
                setBusy(true);
                await k.requestJoin(code, name, label, AVATAR_COLORS[LABELS.indexOf(label) % AVATAR_COLORS.length], prev);
                setBusy(false);
              }} />
            </Row>
          </Card>
        ) : (
          <Card><T>{prev.reason ?? 'This invitation is not valid.'}</T></Card>
        )
      ) : null}
      <Link label="‹ Back" onPress={onBack} />
    </Page>
  );
}

export function QrScanner({ onCode }: { onCode: (x: string) => void }) {
  const [perm, ask] = useCameraPermissions();
  const done = useRef(false);
  if (!perm) return <T sub>Loading camera…</T>;
  if (!perm.granted)
    return (
      <Card>
        <T>Kobbi needs the camera only to read the invitation QR code.</T>
        <Btn label="Allow camera" onPress={ask} />
      </Card>
    );
  return (
    <View style={{ height: 300, borderRadius: 20, overflow: 'hidden' }}>
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => {
          if (done.current) return;
          done.current = true;
          onCode(data);
        }}
      />
    </View>
  );
}

function Waiting() {
  const k = useKobbi();
  const jp = k.joinPending!;
  return (
    <Page>
      <T bold size={26}>Request sent</T>
      <Hero size={130} />
      <Card>
        <T bold>Waiting for {jp.from_label ?? 'the family admin'} to approve</T>
        <T sub>You'll see the family as soon as your request is approved. Nothing about the baby is shown before then.</T>
        <T sub size={13}>Joining as {jp.member.label} · {jp.member.role === 'view' ? 'View only' : 'Caregiver'}</T>
      </Card>
      <Btn label="Check again" kind="soft" onPress={() => k.refresh()} />
      <Btn label="Cancel request" kind="ghost" onPress={() => k.cancelJoin()} />
      <Link label="Log out" onPress={() => k.signOut()} />
    </Page>
  );
}

/** After creating a family. */
export function SetupComplete() {
  const k = useKobbi();
  const nav = useNav();
  const photo = nav.params?.photo as string | null;
  useEffect(() => {
    if (photo && k.family) savePhoto(photo, k.family.id).then((p) => { k.updateFamily({ baby_photo: p }); autoBackup(k, p, 'baby', `${k.family?.baby_name ?? 'baby'}-profile.jpg`, photo); }).catch(() => {});
  }, []);
  return (
    <Page>
      <T bold size={26}>You're all set</T>
      <Hero size={140} />
      <T bold>Your family space is ready.</T>
      <T sub>Ready for your first record?</T>
      <Btn kind="soft" label="Personalise my avatar" onPress={() => nav.replace('avatar')} />
      <Btn kind="soft" label="Invite a caregiver" onPress={() => nav.replace('invite')} />
      <Btn kind="soft" label="Set up reminders" onPress={() => nav.replace('features')} />
      <Btn testID="go-home" label="Go to Home" onPress={() => nav.reset('home')} />
    </Page>
  );
}

/** Me → add email to a guest account. */
export function LinkEmail() {
  const k = useKobbi();
  const nav = useNav();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  useEffect(() => {
    if (sent && k.user && !k.user.anon) {
      k.say('Email added — your account is saved');
      nav.pop();
    }
  }, [k.user?.anon]);
  if (sent) return <Verify email={email} mode="link" onBack={() => setSent(false)} />;
  return (
    <Page>
      <T bold size={24}>Save your account</T>
      <T sub>You're using Kobbi as a guest. Add your email so you can log in on another phone and join the Parent Village.</T>
      <Field label="Email address" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" placeholder="name@example.com" />
      <Btn label="Send code" disabled={!/^\S+@\S+\.\S+$/.test(email.trim())} onPress={async () => { if (await k.linkEmail(email)) setSent(true); }} />
      <T sub size={13}>Or keep your family and save the account with</T>
      <SocialButtons link onDone={() => { k.say('Account saved'); nav.pop(); }} />
      <Link label="‹ Back" onPress={nav.pop} />
    </Page>
  );
}
