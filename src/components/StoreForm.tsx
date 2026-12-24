import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { Field, ErrorBox, Spinner, Toggle } from './ui';
import { isValidThaiTaxId } from '@/lib/taxid';
import { computeTotals } from '@/lib/totals';
import { fmt2 } from '@/lib/format';
import { displayableImageUrl, parseDriveFolderId, uploadStoreFile } from '@/lib/upload';
import type { Store } from '@/lib/types';
import { DRIVE_UPLOAD_URL } from '@/lib/config';

export interface StoreFormValues {
  name: string;
  slug: string;
  legal_name: string;
  tax_id: string;
  branch_code: string;
  address: string;
  phone: string;
  email: string;
  logo_url: string;
  theme_color: string;
  vat_registered: boolean;
  vat_rate: number;
  prices_include_vat: boolean;
  service_charge_rate: number;
  promptpay_id: string;
  paper_width: 58 | 80;
  receipt_header: string;
  receipt_footer: string;
  open_time: string;
  close_time: string;
  booking_enabled: boolean;
  qr_order_enabled: boolean;
  booking_slot_minutes: number;
  drive_folder_id: string;
  drive_upload_url: string;
}

export const emptyStoreForm: StoreFormValues = {
  name: '', slug: '', legal_name: '', tax_id: '', branch_code: '00000', address: '', phone: '', email: '',
  logo_url: '', theme_color: '#ea580c', vat_registered: false, vat_rate: 7, prices_include_vat: true,
  service_charge_rate: 0, promptpay_id: '', paper_width: 80, receipt_header: '', receipt_footer: 'ขอบคุณที่ใช้บริการ',
  open_time: '10:00', close_time: '22:00', booking_enabled: true, qr_order_enabled: true, booking_slot_minutes: 120,
  drive_folder_id: '', drive_upload_url: '',
};

const DRAFT_KEY = 'moreshop-newstore-draft';
const randomSlug = () => `shop-${Math.floor(10000 + Math.random() * 90000)}`;
const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

function Section({ title, desc, children, locked }: { title: string; desc?: string; children: ReactNode; locked?: string }) {
  return (
    <section className="card p-5">
      <h3 className="font-bold text-slate-900">{title}</h3>
      {desc && <p className="mb-4 text-sm text-slate-500">{desc}</p>}
      {locked && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">🔒 {locked}</p>}
      <fieldset disabled={Boolean(locked)} className={`mt-3 grid gap-4 sm:grid-cols-2 ${locked ? 'opacity-60' : ''}`}>{children}</fieldset>
    </section>
  );
}

export default function StoreForm({ initial, onSubmit, submitLabel, savedStore, lockTax }: {
  initial: StoreFormValues; submitLabel: string;
  /** logoFile: a logo picked before the store exists; the caller uploads it once the store is created. */
  onSubmit: (v: StoreFormValues, extra: { logoFile: File | null }) => Promise<void>;
  /** The store as saved in the database (enables logo upload). */
  savedStore?: Pick<Store, 'id' | 'drive_folder_id' | 'drive_upload_url'>;
  /** Tax / VAT fields are read-only (switched off by the platform admin). */
  lockTax?: boolean;
}) {
  const storeId = savedStore?.id;
  const [driveInput, setDriveInput] = useState(initial.drive_folder_id ? `https://drive.google.com/drive/folders/${initial.drive_folder_id}` : '');
  // A new store's form is kept on this device while it is being filled, so it comes back if the
  // phone reloads the page (e.g. after opening the camera or Google Drive to pick the logo).
  const [v, setV] = useState<StoreFormValues>(() => {
    if (storeId) return initial;
    try { const d = sessionStorage.getItem(DRAFT_KEY); if (d) return { ...initial, ...JSON.parse(d) }; } catch { /* ignore */ }
    return initial;
  });
  useEffect(() => {
    if (storeId) return;
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(v)); } catch { /* ignore */ }
  }, [v, storeId]);
  // The Drive upload script is set once for every store (VITE_DRIVE_UPLOAD_URL): hide its box unless this store already has its own.
  const showScript = !DRIVE_UPLOAD_URL || Boolean(initial.drive_upload_url);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pendingLogo, setPendingLogo] = useState<File | null>(null);
  const [pendingPreview, setPendingPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!pendingLogo) { setPendingPreview(null); return; }
    const url = URL.createObjectURL(pendingLogo);
    setPendingPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingLogo]);
  const [error, setError] = useState<string | null>(null);
  const [slugTouched, setSlugTouched] = useState(Boolean(v.slug));
  const set = <K extends keyof StoreFormValues>(k: K, val: StoreFormValues[K]) => setV((x) => ({ ...x, [k]: val }));

  const taxIdBad = v.tax_id !== '' && !isValidThaiTaxId(v.tax_id);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const autoSlug = !storeId && !v.slug;  // new store with no code: the system picks one
    if (!autoSlug && !/^[a-z0-9][a-z0-9-]{1,39}$/.test(v.slug)) { setError('รหัสร้าน (URL) ใช้ a-z, 0-9 และ - อย่างน้อย 2 ตัวอักษร'); return; }
    if (v.tax_id && !/^\d{13}$/.test(v.tax_id)) { setError('เลขประจำตัวผู้เสียภาษีต้องเป็นตัวเลข 13 หลัก'); return; }
    if (v.vat_registered && !v.tax_id) { setError('ร้านที่จด VAT ต้องกรอกเลขประจำตัวผู้เสียภาษี'); return; }
    if (driveInput.trim() && !v.drive_folder_id) { setError('ลิงก์โฟลเดอร์ Google Drive ไม่ถูกต้อง — คัดลอกลิงก์จากแถบที่อยู่ตอนเปิดโฟลเดอร์'); return; }
    if (v.drive_upload_url && !v.drive_upload_url.startsWith('https://script.google.com/')) { setError('ลิงก์ Apps Script ต้องขึ้นต้นด้วย https://script.google.com/'); return; }
    setBusy(true);
    const isDup = (m: string) => m.includes('stores_slug_key') || m.includes('duplicate');
    try {
      for (let i = 0; ; i++) {
        const slug = autoSlug ? randomSlug() : v.slug;
        try { await onSubmit({ ...v, slug, logo_url: displayableImageUrl(v.logo_url) }, { logoFile: pendingLogo }); if (!storeId) sessionStorage.removeItem(DRAFT_KEY); break; }
        catch (err) { if (!(autoSlug && i < 5 && isDup((err as Error).message))) throw err; }
      }
    } catch (err) {
      const m = (err as Error).message;
      setError(isDup(m) ? 'รหัสร้าน (URL) นี้ถูกใช้แล้ว กรุณาเปลี่ยน' : m);
    } finally { setBusy(false); }
  }

  async function onLogo(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('โลโก้ต้องเป็นไฟล์รูปภาพ'); return; }
    if (!savedStore) { setPendingLogo(file); set('logo_url', ''); return; }  // new store: upload after it is created
    setUploading(true);
    try { set('logo_url', await uploadStoreFile(savedStore, file, 'logo')); }
    catch (e) { setError((e as Error).message); }
    finally { setUploading(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <ErrorBox error={error} />
      <Section title="ข้อมูลร้าน" desc="ชื่อและโลโก้จะแสดงบนหน้าสั่งอาหาร ใบเสร็จ และ LINE">
        <Field label="ชื่อร้าน *">
          <input className="input" required value={v.name} onChange={(e) => {
            set('name', e.target.value);
            if (!slugTouched) { const g = slugify(e.target.value); set('slug', g.length >= 2 ? g : ''); }
          }} placeholder="More Shop" />
        </Field>
        <Field label={storeId ? 'รหัสร้านสำหรับลิงก์ (URL) *' : 'รหัสร้านสำหรับลิงก์ (URL) — ไม่บังคับ'}
          hint={storeId
            ? 'ภาษาอังกฤษตัวเล็ก/ตัวเลข/ขีด — ถ้าเปลี่ยน QR โต๊ะและลิงก์เดิมจะใช้ไม่ได้ ต้องพิมพ์ QR ใหม่'
            : v.slug ? 'ภาษาอังกฤษตัวเล็ก/ตัวเลข/ขีด เช่น more-shop' : 'เว้นว่างได้ ระบบจะตั้งรหัสให้เอง (เช่น shop-48213) เปลี่ยนภายหลังได้ที่หน้าตั้งค่าร้าน'}>
          <input className="input" required={Boolean(storeId)} value={v.slug} onChange={(e) => { setSlugTouched(true); set('slug', slugify(e.target.value)); }} placeholder={storeId ? "more-shop" : "เว้นว่างได้"} />
        </Field>
        <Field label="เบอร์โทรร้าน"><input className="input" type="tel" value={v.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
        <Field label="อีเมลร้าน" hint="อีเมลติดต่อของร้านนี้ (แยกจากร้านอื่น)"><input className="input" type="email" value={v.email} onChange={(e) => set('email', e.target.value)} /></Field>
        <Field label="ที่อยู่" className="sm:col-span-2"><textarea className="input" rows={2} value={v.address} onChange={(e) => set('address', e.target.value)} /></Field>
        <Field label="โลโก้ร้าน" className="sm:col-span-2"
          hint={pendingLogo
            ? `จะอัปโหลด “${pendingLogo.name}” ${v.drive_folder_id ? 'ไปเก็บในโฟลเดอร์ Google Drive ของร้าน' : 'ไปเก็บในระบบ'} หลังกด “${submitLabel}”`
            : storeId
              ? `กดปุ่มรูปเพื่อเลือกไฟล์จากเครื่อง / มือถือ / Google Drive${savedStore?.drive_folder_id ? ' — เก็บในโฟลเดอร์ Google Drive ของร้าน' : ''} หรือวางลิงก์รูป`
              : 'กดปุ่มรูปเพื่อเลือกไฟล์จากเครื่อง / มือถือ / Google Drive หรือวางลิงก์รูป (ลิงก์แชร์ของ Google Drive ใช้ได้)'}>
          <div className="flex items-center gap-2">
            {(pendingPreview || v.logo_url) && (
              <div className="relative shrink-0">
                <img src={pendingPreview ?? displayableImageUrl(v.logo_url)} alt="" className="h-14 w-14 rounded-xl border border-slate-200 object-cover" />
                <button type="button" aria-label="เอาโลโก้ออก" onClick={() => { setPendingLogo(null); set('logo_url', ''); }}
                  className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-slate-700 text-white"><X className="h-3 w-3" /></button>
              </div>
            )}
            <label className="btn-secondary shrink-0 cursor-pointer">
              {uploading ? <Spinner /> : <ImagePlus className="h-4 w-4" />} เลือกรูป
              <input type="file" accept="image/*" className="hidden" onChange={(e) => { void onLogo(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
            <input className="input" value={pendingLogo ? '' : v.logo_url} disabled={!!pendingLogo}
              onChange={(e) => set('logo_url', e.target.value)} placeholder={pendingLogo ? 'ใช้ไฟล์ที่เลือก' : 'หรือวางลิงก์รูป https://…'} />
          </div>
        </Field>
        <Field label="สีประจำร้าน">
          <div className="flex items-center gap-2">
            <input type="color" className="h-10 w-14 cursor-pointer rounded-lg border border-slate-200" value={v.theme_color} onChange={(e) => set('theme_color', e.target.value)} />
            <input className="input" value={v.theme_color} onChange={(e) => set('theme_color', e.target.value)} pattern="#[0-9a-fA-F]{6}" />
          </div>
        </Field>
      </Section>

      <Section title="ที่เก็บรูปภาพ (Google Drive)" desc="รูปเมนู โลโก้ และรูปใบเสร็จรายจ่ายของร้านนี้จะเก็บในโฟลเดอร์ Google Drive นี้ ไม่กินพื้นที่ฐานข้อมูล — เว้นว่างได้ ระบบจะเก็บรูปไว้ในระบบแทน">
        <Field label="ลิงก์โฟลเดอร์ Google Drive ของร้าน" className="sm:col-span-2"
          hint={driveInput && v.drive_folder_id ? `✓ รหัสโฟลเดอร์: ${v.drive_folder_id} — ระบบจะสร้างโฟลเดอร์ย่อย เมนู / โลโก้ / ใบเสร็จรายจ่าย ให้เอง` : 'เปิดโฟลเดอร์ใน Google Drive แล้วคัดลอกลิงก์จากแถบที่อยู่มาวาง เช่น https://drive.google.com/drive/folders/…'}>
          <input className="input" value={driveInput} placeholder="https://drive.google.com/drive/folders/…"
            onChange={(e) => { setDriveInput(e.target.value); set('drive_folder_id', parseDriveFolderId(e.target.value)); }} />
        </Field>
        {showScript && (
          <Field label="ลิงก์ Apps Script (Web app)" className="sm:col-span-2" hint="ได้จากการ Deploy ไฟล์ apps-script/DriveUpload.gs — เว้นว่างได้ถ้าผู้ดูแลระบบตั้งค่าไว้ให้ทุกร้านแล้ว">
            <input className="input" value={v.drive_upload_url} placeholder="https://script.google.com/macros/s/…/exec" onChange={(e) => set('drive_upload_url', e.target.value.trim())} />
          </Field>
        )}
      </Section>

      <Section title="ข้อมูลภาษี" desc="ใช้พิมพ์บนใบเสร็จ/ใบกำกับภาษี และหัวรายงานยื่นสรรพากร"
        locked={lockTax ? 'ผู้ดูแลระบบล็อกข้อมูลภาษี/VAT ของร้านนี้ไว้ — ติดต่อผู้ดูแลหากต้องการแก้ไข' : undefined}>
        <Field label="ชื่อผู้ประกอบการ / นิติบุคคล" hint="เช่น บริษัท มอร์ ช็อป จำกัด หรือ ชื่อ-นามสกุลเจ้าของ">
          <input className="input" value={v.legal_name} onChange={(e) => set('legal_name', e.target.value)} />
        </Field>
        <Field label="เลขประจำตัวผู้เสียภาษี (13 หลัก)" hint={taxIdBad ? <span className="text-amber-600">เลขนี้ไม่ผ่านการตรวจสอบหลักสุดท้าย — โปรดตรวจอีกครั้ง</span> : undefined}>
          <input className="input" inputMode="numeric" maxLength={13} value={v.tax_id} onChange={(e) => set('tax_id', e.target.value.replace(/\D/g, ''))} />
        </Field>
        <Field label="สาขา" hint="00000 = สำนักงานใหญ่">
          <input className="input" inputMode="numeric" maxLength={5} value={v.branch_code} onChange={(e) => set('branch_code', e.target.value.replace(/\D/g, '').slice(0, 5))} />
        </Field>
        <div className="space-y-3 pt-6">
          <Toggle checked={v.vat_registered} onChange={(x) => set('vat_registered', x)} label="จดทะเบียนภาษีมูลค่าเพิ่ม (VAT)" />
        </div>
        {v.vat_registered && (
          <div className="space-y-3 sm:col-span-2">
            <span className="label">วิธีคิด VAT ของร้านนี้</span>
            <div className="grid gap-3 sm:grid-cols-2">
              {([true, false] as const).map((inc) => {
                const ex = computeTotals({ ...v, prices_include_vat: inc }, 100);
                const active = v.prices_include_vat === inc;
                return (
                  <button key={String(inc)} type="button" onClick={() => set('prices_include_vat', inc)}
                    className={`rounded-xl border-2 p-4 text-left transition ${active ? 'border-brand-500 bg-brand-50' : 'border-slate-200 bg-white hover:border-slate-300'}`}>
                    <div className="flex items-center gap-2 font-bold">
                      <span className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${active ? 'border-brand-600' : 'border-slate-300'}`}>
                        {active && <span className="h-2.5 w-2.5 rounded-full bg-brand-600" />}
                      </span>
                      {inc ? 'VAT ใน (ราคารวม VAT แล้ว)' : 'VAT นอก (บวก VAT เพิ่ม)'}
                    </div>
                    <p className="mt-1 text-sm text-slate-500">
                      {inc ? 'ราคาบนเมนูคือราคาที่ลูกค้าจ่าย ระบบถอด VAT ออกมาแสดงในใบเสร็จ' : 'ราคาบนเมนูยังไม่รวม VAT ระบบบวก VAT เพิ่มตอนเช็คบิล'}
                    </p>
                    <div className="mt-2 rounded-lg bg-white/70 px-3 py-2 text-xs text-slate-600 ring-1 ring-slate-100">
                      ตัวอย่าง เมนูราคา ฿100{Number(v.service_charge_rate) > 0 ? ` + ค่าบริการ ${Number(v.service_charge_rate)}%` : ''}:
                      {' '}VAT ฿{fmt2(ex.vat)} · <b>ลูกค้าจ่าย ฿{fmt2(ex.total)}</b>
                    </div>
                  </button>
                );
              })}
            </div>
            <Field label="อัตรา VAT (%)" className="sm:w-48">
              <input className="input" type="number" step="0.01" min={0} max={30} value={v.vat_rate} onChange={(e) => set('vat_rate', Number(e.target.value))} />
            </Field>
            <p className="text-xs text-slate-400">เปลี่ยนวิธีคิดแล้ว มีผลกับบิลถัดไป — บิลที่ชำระแล้วไม่เปลี่ยนตาม</p>
          </div>
        )}
        <Field label="ค่าบริการ / Service charge (%)" hint="ใส่ 0 ถ้าไม่เก็บ">
          <input className="input" type="number" step="0.01" min={0} max={30} value={v.service_charge_rate} onChange={(e) => set('service_charge_rate', Number(e.target.value))} />
        </Field>
      </Section>

      <Section title="การรับเงินและใบเสร็จ">
        <Field label="พร้อมเพย์ (เบอร์มือถือ / เลขผู้เสียภาษี)" hint="ใช้สร้าง QR จ่ายเงินพร้อมยอด บนใบแจ้งค่าอาหาร">
          <input className="input" inputMode="numeric" value={v.promptpay_id} onChange={(e) => set('promptpay_id', e.target.value.replace(/[^\d]/g, ''))} />
        </Field>
        <Field label="ขนาดกระดาษเครื่องพิมพ์ใบเสร็จ">
          <select className="input" value={v.paper_width} onChange={(e) => set('paper_width', Number(e.target.value) as 58 | 80)}>
            <option value={80}>80 มม. (มาตรฐานร้านอาหาร)</option>
            <option value={58}>58 มม. (เครื่องพกพา)</option>
          </select>
        </Field>
        <Field label="ข้อความหัวใบเสร็จ"><input className="input" value={v.receipt_header} onChange={(e) => set('receipt_header', e.target.value)} placeholder="เช่น เปิดทุกวัน 10:00–22:00" /></Field>
        <Field label="ข้อความท้ายใบเสร็จ"><input className="input" value={v.receipt_footer} onChange={(e) => set('receipt_footer', e.target.value)} /></Field>
      </Section>

      <Section title="เวลาทำการ การจอง และการสั่งออนไลน์">
        <Field label="เวลาเปิด"><input className="input" type="time" value={v.open_time} onChange={(e) => set('open_time', e.target.value)} /></Field>
        <Field label="เวลาปิด"><input className="input" type="time" value={v.close_time} onChange={(e) => set('close_time', e.target.value)} /></Field>
        <Field label="ระยะเวลาต่อการจอง 1 รอบ (นาที)" hint="ใช้กันการจองโต๊ะเดียวกันซ้อนเวลา">
          <input className="input" type="number" min={15} max={600} step={15} value={v.booking_slot_minutes} onChange={(e) => set('booking_slot_minutes', Number(e.target.value))} />
        </Field>
        <div className="space-y-3 pt-6">
          <Toggle checked={v.booking_enabled} onChange={(x) => set('booking_enabled', x)} label="เปิดรับจองโต๊ะออนไลน์ (LINE / ลิงก์)" />
          <Toggle checked={v.qr_order_enabled} onChange={(x) => set('qr_order_enabled', x)} label="เปิดให้ลูกค้าสั่งอาหารเอง (QR / LINE)" />
        </div>
      </Section>

      <div className="sticky bottom-0 -mx-1 flex justify-end bg-gradient-to-t from-orange-100/90 via-orange-100/60 to-transparent px-1 pb-2 pt-4">
        <button className="btn-primary px-8 py-3" disabled={busy}>{busy && <Spinner />}{submitLabel}</button>
      </div>
    </form>
  );
}
