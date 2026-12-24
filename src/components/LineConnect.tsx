import { useEffect, useState } from 'react';
import { BellRing, Link2, Unlink } from 'lucide-react';
import { callFunction, supabase } from '@/lib/supabase';
import { platformLineApp } from '@/lib/liff';
import { isLineEmail } from '@/lib/lineUser';
import { useAuth } from '@/lib/auth';
import { Modal, Spinner, Toggle, toast } from '@/components/ui';

interface Row { display_name: string | null; picture_url: string | null; notify: boolean }

/** รับแจ้งเตือนค่าบริการทาง LINE: link / unlink the owner's LINE, notices on / off. */
export default function LineConnect() {
  const { user } = useAuth();
  const lineOnly = isLineEmail(user?.email);
  const [app, setApp] = useState<{ liffId: string; oaUrl: string } | null>(null);
  const [row, setRow] = useState<Row | null | undefined>(undefined);
  const [busy, setBusy] = useState<string | null>(null);
  const [unlinkOpen, setUnlinkOpen] = useState(false);
  const load = async () => {
    const { data } = await supabase.from('line_accounts').select('display_name, picture_url, notify').maybeSingle();
    setRow((data as Row | null) ?? null);
  };
  useEffect(() => {
    void platformLineApp(() => supabase.rpc('public_line_app')).then(setApp);
    void load();
  }, []);
  if (!app?.liffId || row === undefined) return null;

  async function link() {
    setBusy('link');
    try {
      const r = await callFunction<{ url: string }>('line-auth', { action: 'link_start' });
      window.location.href = r.url;
    } catch (e) { toast.err((e as Error).message); setBusy(null); }
  }
  async function setNotify(on: boolean) {
    setBusy('notify');
    try { await callFunction('line-auth', { action: 'notify', on }); await load(); toast.ok(on ? 'เปิดแจ้งเตือนทาง LINE แล้ว' : 'ปิดแจ้งเตือนทาง LINE แล้ว'); }
    catch (e) { toast.err((e as Error).message); } finally { setBusy(null); }
  }
  async function unlink() {
    setBusy('unlink');
    try { await callFunction('line-auth', { action: 'unlink' }); setUnlinkOpen(false); await load(); toast.ok('ยกเลิกการเชื่อม LINE แล้ว'); }
    catch (e) { toast.err((e as Error).message); } finally { setBusy(null); }
  }

  return (
    <section className="card p-5">
      <h2 className="flex items-center gap-2 text-lg font-bold"><BellRing className="h-5 w-5 text-[#06C755]" /> รับแจ้งเตือนทาง LINE</h2>
      {!row ? (
        <>
          <p className="mt-1 text-sm text-slate-600">เชื่อมบัญชี LINE เพื่อรับแจ้งเตือนเมื่อใกล้ถึงวันชำระ ถึงกำหนด ชำระสำเร็จ และเมื่อราคาโปรใกล้หมด — และเข้าระบบด้วย LINE ได้</p>
          <button className="mt-3 flex min-h-[44px] items-center gap-2 rounded-xl bg-[#06C755] px-4 font-bold text-white hover:bg-[#05b34c] disabled:opacity-60" disabled={busy === 'link'} onClick={link}>
            {busy === 'link' ? <Spinner /> : <Link2 className="h-5 w-5" />} เชื่อมบัญชี LINE
          </button>
        </>
      ) : (
        <>
          <div className="mt-3 flex items-center gap-3">
            {row.picture_url ? <img src={row.picture_url} alt="" className="h-11 w-11 rounded-full" /> : <div className="h-11 w-11 rounded-full bg-[#06C755]/20" />}
            <div className="min-w-0 flex-1 text-sm"><div className="font-semibold">{row.display_name ?? 'บัญชี LINE'}</div><div className="text-slate-500">เชื่อมแล้ว</div></div>
            {!lineOnly && <button className="btn-ghost text-slate-500" onClick={() => setUnlinkOpen(true)}><Unlink className="h-4 w-4" /> ยกเลิกการเชื่อม</button>}
          </div>
          <div className="mt-3"><Toggle checked={row.notify} onChange={(v) => void setNotify(v)} label="ส่งแจ้งเตือนค่าบริการเข้า LINE นี้" /></div>
        </>
      )}
      {app.oaUrl && <p className="mt-3 text-xs text-slate-500">ต้องเพิ่ม LINE OA ของ More Shop เป็นเพื่อนด้วย จึงจะได้รับข้อความ — <a className="font-semibold text-[#06a849] underline" href={app.oaUrl} target="_blank" rel="noreferrer">เพิ่มเพื่อน</a></p>}
      <Modal open={unlinkOpen} onClose={() => setUnlinkOpen(false)} title="ยกเลิกการเชื่อม LINE?"
        footer={<>
          <button className="btn-ghost" onClick={() => setUnlinkOpen(false)} autoFocus>ไม่ยกเลิก</button>
          <button className="btn-primary bg-red-600 hover:bg-red-700" disabled={busy === 'unlink'} onClick={unlink}>{busy === 'unlink' ? <Spinner /> : null} ยกเลิกการเชื่อม</button>
        </>}>
        <p className="text-sm text-slate-600">จะไม่ได้รับแจ้งเตือนทาง LINE อีก และเข้าสู่ระบบด้วย LINE ไม่ได้ (ยังเข้าด้วยอีเมลได้ตามเดิม)</p>
      </Modal>
    </section>
  );
}
