import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { platformLineApp } from '@/lib/liff';
import { supabase } from '@/lib/supabase';
import { APP_NAME } from '@/lib/config';

const UPDATED = '24 ธันวาคม 2569';

function useContact() {
  const [oa, setOa] = useState('');
  useEffect(() => { void platformLineApp(() => supabase.rpc('public_line_app')).then((a) => setOa(a.oaUrl)); }, []);
  return oa;
}

function Shell({ title, children }: { title: string; children: ReactNode }) {
  useEffect(() => { document.title = `${title} · ${APP_NAME}`; }, [title]);
  return (
    <div className="mx-auto max-w-2xl p-4 sm:p-8">
      <div className="mb-4 flex items-center gap-3">
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-10 w-10 rounded-xl" />
        <div><div className="font-bold">{APP_NAME}</div><div className="text-xs text-slate-500">ปรับปรุงล่าสุด {UPDATED}</div></div>
      </div>
      <article className="card space-y-4 p-5 text-sm leading-relaxed text-slate-700 sm:p-7 [&_h2]:mt-2 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-slate-900 [&_li]:ml-5 [&_li]:list-disc">
        <h1 className="text-xl font-bold text-slate-900">{title}</h1>
        {children}
      </article>
    </div>
  );
}

function Contact({ oa }: { oa: string }) {
  return oa
    ? <p>ติดต่อผู้ให้บริการ: LINE Official Account ของ {APP_NAME} — <a className="text-brand-700 underline" href={oa} target="_blank" rel="noreferrer">เพิ่มเพื่อน / ส่งข้อความ</a></p>
    : <p>ติดต่อผู้ให้บริการผ่านช่องทางที่แจ้งไว้ในระบบ {APP_NAME}</p>;
}

/** นโยบายความเป็นส่วนตัว (ลิงก์สาธารณะสำหรับ Google Play / App Store) */
export function PrivacyPage() {
  const oa = useContact();
  return (
    <Shell title="นโยบายความเป็นส่วนตัว">
      <p>{APP_NAME} เป็นระบบจัดการร้าน (POS, ออเดอร์, จองโต๊ะ, บัญชีรับ-จ่าย) สำหรับเจ้าของร้านและพนักงาน เอกสารนี้อธิบายว่าเราเก็บข้อมูลอะไร ใช้ทำอะไร และคุณควบคุมข้อมูลได้อย่างไร</p>
      <h2>ข้อมูลที่เก็บ</h2>
      <ul>
        <li>ข้อมูลบัญชี: อีเมล ชื่อ เบอร์โทร ชื่อร้าน หรือชื่อและรหัสผู้ใช้ LINE เมื่อเข้าสู่ระบบด้วย LINE</li>
        <li>ข้อมูลร้านที่คุณบันทึก: เมนู ราคา รูปภาพ โต๊ะ ออเดอร์ การจอง รายรับ-รายจ่าย พนักงาน</li>
        <li>ข้อมูลลูกค้าของร้านที่ร้านบันทึกหรือที่ลูกค้ากรอกตอนสั่ง/จอง เช่น ชื่อ เบอร์โทร และชื่อ LINE</li>
        <li>ข้อมูลการชำระค่าบริการ: แพ็กเกจ ยอดเงิน และรูปสลิปที่แนบ (ไม่เก็บเลขบัตร — การชำระด้วยบัตรทำผ่าน Stripe)</li>
        <li>บันทึกข้อผิดพลาดของระบบ (ข้อความผิดพลาด หน้าที่ใช้ ประเภทอุปกรณ์) เพื่อแก้ไขปัญหา</li>
      </ul>
      <h2>ใช้ข้อมูลเพื่อ</h2>
      <ul>
        <li>ให้บริการระบบร้าน เข้าสู่ระบบ และแยกข้อมูลของแต่ละร้าน</li>
        <li>ส่งการแจ้งเตือนทาง LINE ที่คุณเปิดไว้ เช่น ออเดอร์ใหม่ หรือวันครบกำหนดค่าบริการ</li>
        <li>ตรวจสอบการชำระค่าบริการ และติดต่อเมื่อบัญชีมีปัญหา</li>
      </ul>
      <p>เราไม่ขายข้อมูล ไม่ใช้ข้อมูลเพื่อโฆษณา และไม่ติดตามการใช้งานข้ามแอปหรือเว็บไซต์อื่น</p>
      <h2>ผู้ให้บริการที่เกี่ยวข้อง</h2>
      <ul>
        <li>Supabase — ฐานข้อมูลและที่เก็บไฟล์ (เข้ารหัสระหว่างส่ง)</li>
        <li>LINE — เข้าสู่ระบบด้วย LINE และส่งข้อความแจ้งเตือน</li>
        <li>Stripe — รับชำระด้วยบัตร</li>
        <li>Google Drive — เฉพาะร้านที่ตั้งให้เก็บรูปไว้ใน Google Drive ของร้านเอง</li>
      </ul>
      <h2>การเก็บรักษาและการลบ</h2>
      <p>เราเก็บข้อมูลไว้ตลอดเวลาที่บัญชียังใช้งาน คุณลบบัญชีได้เองที่เมนู “บัญชีของฉัน” → “ลบบัญชี” ทั้งในแอปและบนเว็บ ระบบจะลบบัญชี ข้อมูลส่วนตัว และร้านที่คุณเป็นเจ้าของคนเดียวพร้อมข้อมูลทั้งหมดทันที <Link className="text-brand-700 underline" to="/delete-account">วิธีลบบัญชี</Link></p>
      <h2>สิทธิ์ของคุณ</h2>
      <p>คุณขอดู แก้ไข หรือลบข้อมูลของคุณได้ตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562</p>
      <h2>ติดต่อเรา</h2>
      <Contact oa={oa} />
    </Shell>
  );
}

/** วิธีลบบัญชี (ลิงก์สาธารณะที่ Google Play ขอ) */
export function DeleteAccountPage() {
  const oa = useContact();
  return (
    <Shell title={`ลบบัญชี ${APP_NAME}`}>
      <h2>ลบบัญชีด้วยตัวเอง</h2>
      <ol className="ml-5 list-decimal space-y-1">
        <li>เข้าสู่ระบบ {APP_NAME} ในแอปหรือบนเว็บ</li>
        <li>เปิดเมนู “บัญชีของฉัน”</li>
        <li>กด “ลบบัญชีของฉัน” พิมพ์คำว่า “ลบบัญชี” แล้วกด “ลบบัญชีถาวร”</li>
      </ol>
      <p><Link className="btn-primary mt-1" to="/account">เข้าสู่ระบบเพื่อลบบัญชี</Link></p>
      <h2>ข้อมูลที่ถูกลบ</h2>
      <ul>
        <li>บัญชีผู้ใช้ ข้อมูลส่วนตัว และการเชื่อม LINE</li>
        <li>ประวัติการชำระค่าบริการและรูปสลิป (และยกเลิกการตัดบัตรอัตโนมัติ)</li>
        <li>ร้านที่คุณเป็นเจ้าของคนเดียว พร้อมเมนู ออเดอร์ การจอง บัญชี และรูปภาพของร้าน</li>
      </ul>
      <p>ร้านที่มีเจ้าของคนอื่นด้วยจะไม่ถูกลบ — ลบเฉพาะสิทธิ์ของคุณในร้านนั้น ข้อมูลถูกลบทันทีและกู้คืนไม่ได้</p>
      <h2>เข้าสู่ระบบไม่ได้?</h2>
      <p>ส่งคำขอลบบัญชีพร้อมอีเมลหรือชื่อ LINE ที่ใช้สมัคร เราจะลบให้ภายใน 30 วัน</p>
      <Contact oa={oa} />
    </Shell>
  );
}
