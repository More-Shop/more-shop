import { useEffect, useState, type FormEvent } from 'react';
import { platformLineApp } from '@/lib/liff';
import { loginEmail } from '@/lib/lineUser';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { APP_NAME, publicBaseUrl } from '@/lib/config';
import { isNativeApp } from '@/lib/native';
import { ErrorBox, Field, Spinner } from '@/components/ui';

type Mode = 'login' | 'signup' | 'forgot';

export default function Login({ admin = false }: { admin?: boolean }) {
  const { notice } = useAuth();
  // Shareable sign-up link: <site>/#/signup opens the sign-up form directly.
  const [mode, setMode] = useState<Mode>(() => (!admin && window.location.hash.startsWith('#/signup') ? 'signup' : 'login'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [profile, setProfile] = useState({ full_name: '', phone: '', business_name: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [liffId, setLiffId] = useState('');
  useEffect(() => { if (!admin && !isNativeApp) void platformLineApp(() => supabase.rpc('public_line_app')).then((a) => setLiffId(a.liffId)); }, [admin]);

  // Links in e-mails must open the website (the app's own address only works inside the app).
  const backUrl = () => (isNativeApp ? publicBaseUrl() : window.location.origin + window.location.pathname);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setInfo(null);
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email: loginEmail(email), password });
        if (error) throw error;
      } else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email, password, options: { emailRedirectTo: backUrl(), data: profile },
        });
        if (error) throw error;
        if (!data.session) setInfo('สมัครเรียบร้อย — กรุณายืนยันอีเมลจากกล่องจดหมาย จากนั้นรอผู้ดูแลระบบอนุมัติบัญชี');
      } else if (!email.includes('@')) {
        throw new Error('บัญชีพนักงาน (ชื่อผู้ใช้) — ให้เจ้าของร้านตั้งรหัสผ่านใหม่ให้ที่เมนู “พนักงาน”');
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: backUrl(),
        });
        if (error) throw error;
        setInfo('ส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่อีเมลแล้ว');
      }
    } catch (err) {
      const m = (err as Error).message;
      setError(m === 'Invalid login credentials' ? (email.includes('@') ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' : 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง') : m);
    } finally {
      setBusy(false);
    }
  }

  const title = { login: 'เข้าสู่ระบบ', signup: 'สมัครใช้งาน', forgot: 'ลืมรหัสผ่าน' }[mode];

  return (
    <div className="flex min-h-full items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-2">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-16 w-16 rounded-2xl shadow-lg" />
          <h1 className="text-2xl font-bold text-slate-900">{APP_NAME}{admin && ' · ผู้ดูแลระบบ'}</h1>
          <p className="text-sm text-slate-500">ระบบจัดการร้าน · POS · บัญชี · จองโต๊ะ</p>
        </div>
        <form onSubmit={submit} className="card space-y-4 p-6">
          <h2 className="text-lg font-bold">{title}</h2>
          {notice && !error && !info && <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{notice}</div>}
          <ErrorBox error={error} />
          {info && <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">{info}</div>}
          {liffId && mode !== 'forgot' && (
            <>
              <a href={`https://liff.line.me/${liffId}`} className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#06C755] px-4 font-bold text-white hover:bg-[#05b34c]">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true"><path d="M12 3C6.48 3 2 6.6 2 11.04c0 3.98 3.56 7.31 8.37 7.94.33.07.77.22.88.5.1.25.07.65.03.9l-.14.86c-.04.25-.2 1 .88.54 1.08-.45 5.83-3.43 7.95-5.88C21.4 14.3 22 12.75 22 11.04 22 6.6 17.52 3 12 3z" /></svg>
                {mode === 'signup' ? 'สมัครใช้งานด้วย LINE' : 'เข้าสู่ระบบด้วย LINE'}
              </a>
              <div className="flex items-center gap-3 text-xs text-slate-400"><span className="h-px flex-1 bg-slate-200" />หรือใช้อีเมล<span className="h-px flex-1 bg-slate-200" /></div>
            </>
          )}
          {mode === 'login' && !admin
            ? <Field label="อีเมล หรือ ชื่อผู้ใช้พนักงาน" hint="พนักงานใช้ชื่อผู้ใช้ที่เจ้าของร้านสร้างให้">
                <input className="input" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} required value={email} onChange={(e) => setEmail(e.target.value)} />
              </Field>
            : <Field label="อีเมล">
                <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </Field>}
          {mode === 'signup' && <>
            <Field label="ชื่อ-นามสกุล"><input className="input" required value={profile.full_name} onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} /></Field>
            <Field label="เบอร์โทรศัพท์"><input className="input" type="tel" required value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} /></Field>
            <Field label="ชื่อร้านที่จะใช้ระบบ" hint="ถ้าเป็นพนักงานของร้าน ใส่ชื่อร้านที่ทำงาน"><input className="input" value={profile.business_name} onChange={(e) => setProfile({ ...profile, business_name: e.target.value })} /></Field>
          </>}
          {mode !== 'forgot' && (
            <Field label="รหัสผ่าน" hint={mode === 'signup' ? 'อย่างน้อย 8 ตัวอักษร' : undefined}>
              <input className="input" type="password" required minLength={mode === 'signup' ? 8 : 1}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
          )}
          <button className="btn-primary w-full py-3" disabled={busy}>{busy && <Spinner />}{title}</button>
          <div className="flex justify-between text-sm">
            {admin ? <span /> : mode === 'login'
              ? <button type="button" className="text-brand-700 hover:underline" onClick={() => setMode('signup')}>สมัครใช้งานใหม่</button>
              : <button type="button" className="text-brand-700 hover:underline" onClick={() => setMode('login')}>มีบัญชีแล้ว? เข้าสู่ระบบ</button>}
            {mode === 'login' && <button type="button" className="text-slate-500 hover:underline" onClick={() => setMode('forgot')}>ลืมรหัสผ่าน</button>}
          </div>
        </form>
        <p className="mt-4 text-center text-xs text-slate-400">พนักงานไม่ต้องสมัครเอง — เจ้าของร้านสร้างชื่อผู้ใช้และรหัสผ่านให้ที่เมนู “พนักงาน”</p>
        {!admin && <p className="mt-2 text-center text-xs"><a className="text-slate-500 underline" href={`${publicBaseUrl()}#/privacy`} target="_blank" rel="noreferrer">นโยบายความเป็นส่วนตัว</a></p>}
      </div>
    </div>
  );
}
