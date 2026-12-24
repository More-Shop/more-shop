import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, RefreshCw } from 'lucide-react';
import { callFunction, supabase } from '@/lib/supabase';
import { initLiff, loadLiff, platformLineApp } from '@/lib/liff';
import { APP_NAME } from '@/lib/config';
import { Spinner } from '@/components/ui';

/** Query value from the address, also inside LIFF's liff.state (?go=billing / ?link=code). */
function q(name: string) {
  const p = new URLSearchParams(window.location.search);
  if (p.get(name)) return p.get(name);
  const st = p.get('liff.state');
  return st ? new URLSearchParams(decodeURIComponent(st).replace(/^[^?]*\?/, '')).get(name) : null;
}
const base = () => `${window.location.origin}${window.location.pathname}`;

/**
 * เข้าสู่ระบบ / สมัครด้วย LINE (LIFF endpoint "<site>/?app=line", opened from the LINE OA menu
 * or the "เข้าสู่ระบบด้วย LINE" button). ?link=<code> links LINE to an e-mail account instead.
 */
export default function LineLogin() {
  const [step, setStep] = useState<'wait' | 'redirect' | 'linked' | 'error'>('wait');
  const [msg, setMsg] = useState('กำลังเชื่อมต่อ LINE…');
  const [name, setName] = useState('');
  const started = useRef(false);
  const code = q('link');
  const go = q('go');

  async function run() {
    setStep('wait'); setMsg('กำลังเชื่อมต่อ LINE…');
    try {
      const app = await platformLineApp(() => supabase.rpc('public_line_app'));
      if (!app.liffId) throw new Error('ยังไม่ได้เปิดใช้การเข้าระบบด้วย LINE — ติดต่อผู้ดูแลระบบ');
      const r = await initLiff(app.liffId);
      if (!r) { setStep('redirect'); setMsg('กำลังพาไปหน้าเข้าสู่ระบบ LINE…'); return; }
      if (!r.idToken) throw new Error('LINE ไม่ส่งข้อมูลบัญชีมา — ผู้ดูแลต้องเปิด scope openid ใน LIFF');
      if (code) {
        setMsg('กำลังเชื่อมบัญชี LINE…');
        const x = await callFunction<{ name: string }>('line-auth', { action: 'link', idToken: r.idToken, code });
        setName(x.name); setStep('linked');
        return;
      }
      setMsg(`สวัสดี ${r.profile.displayName} — กำลังเข้าสู่ระบบ…`);
      const s = await callFunction<{ access_token: string; refresh_token: string }>('line-auth', { action: 'login', idToken: r.idToken });
      const { error } = await supabase.auth.setSession(s);
      if (error) throw error;
      const store = q('store');
      window.location.replace(`${base()}#/${go === 'billing' ? `billing${store && /^[0-9a-f-]{36}$|^new$/i.test(store) ? `?store=${store}` : ''}` : ''}`);
    } catch (e) {
      setStep('error'); setMsg((e as Error).message || 'เข้าสู่ระบบด้วย LINE ไม่สำเร็จ');
    }
  }
  useEffect(() => { if (!started.current) { started.current = true; void run(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Token expired / wrong account: sign out of LINE here and log in again. */
  async function retry() {
    try { const l = await loadLiff(); if (l.isLoggedIn()) { l.logout(); } } catch { /* ignore */ }
    void run();
  }
  async function close() {
    try { const l = await loadLiff(); if (l.isInClient()) { l.closeWindow(); return; } } catch { /* ignore */ }
    window.location.replace(`${base()}#/billing`);
  }

  return (
    <div className="flex min-h-full items-center justify-center p-4">
      <div className="card w-full max-w-sm p-6 text-center">
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="mx-auto h-14 w-14 rounded-2xl shadow" />
        <h1 className="mt-3 text-lg font-bold">{code ? 'เชื่อมบัญชี LINE' : `เข้าสู่ระบบ ${APP_NAME} ด้วย LINE`}</h1>
        {step === 'linked' ? (
          <div className="mt-4 space-y-3" role="status">
            <CheckCircle2 className="mx-auto h-10 w-10 text-green-600" />
            <p className="text-sm text-slate-700">เชื่อมบัญชี LINE <b>{name}</b> แล้ว<br />ต่อไปจะได้รับแจ้งเตือนค่าบริการทาง LINE และเข้าระบบด้วย LINE ได้</p>
            <button className="btn-primary w-full" onClick={close}>เสร็จแล้ว</button>
          </div>
        ) : step === 'error' ? (
          <div className="mt-4 space-y-3" role="alert">
            <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{msg}</p>
            <button className="btn-primary w-full" onClick={retry}><RefreshCw className="h-4 w-4" /> ลองใหม่</button>
            <a className="btn-ghost w-full" href={`${base()}#/`}>เข้าสู่ระบบด้วยอีเมลแทน</a>
          </div>
        ) : (
          <div className="mt-5 flex items-center justify-center gap-2 text-sm text-slate-600" role="status"><Spinner /> {msg}</div>
        )}
      </div>
    </div>
  );
}
