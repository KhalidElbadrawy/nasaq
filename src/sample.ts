// The sample project. All entities and activities are fictional.
import { bi, type Claim, type Project, type Role, uid } from './types'

const owned: Record<string, Record<string, Claim>> = {
  mda: { a1: 'A', a2: 'A', a3: 'A', a4: 'A', a7: 'A', a10: 'A' },
  pmo: { a1: 'R', a2: 'R', a5: 'A', a7: 'A', a10: 'R', a12: 'A' },
  nda: { a4: 'A', a7: 'R', a9: 'A', a14: 'R' },
  fin: { a3: 'R', a6: 'A', a13: 'A' },
  ssc: { a6: 'A', a11: 'A', a12: 'R', a13: 'R', a14: 'R' },
}

const resolved: Record<string, Record<string, Role>> = {
  a1: { fin: 'C', nda: 'I' },
  a3: { pmo: 'C' },
  a5: { mda: 'I', fin: 'C' },
  a6: { pmo: 'C', mda: 'I' },
  a9: { ssc: 'C', mda: 'I' },
  a10: { fin: 'I' },
  a11: { pmo: 'I' },
  a12: { mda: 'I' },
}

/** Sample answers for one entity. Anything it does not own goes to "Not ours". */
export function sampleAnswers(p: Project, entityId: string): Record<string, Claim> | null {
  if (!owned[entityId]) return null
  const out: Record<string, Claim> = {}
  for (const a of p.activities) out[a.id] = owned[entityId][a.id] ?? 'N'
  return out
}

export function makeSample(): Project {
  const now = Date.now()
  const act = (id: string, phase: string, en: string, ar: string, decision = false) => ({ id, phase, title: bi(en, ar), decision })
  const p: Project = {
    id: uid(),
    sample: true,
    name: bi('Digital Services Programme', 'برنامج الخدمات الرقمية'),
    client: bi('Ministry of Digital Affairs', 'وزارة الشؤون الرقمية'),
    createdAt: now,
    updatedAt: now,
    entities: [
      {
        id: 'mda', name: bi('Ministry of Digital Affairs', 'وزارة الشؤون الرقمية'), short: bi('Ministry', 'الوزارة'), color: '#00338D',
        units: [
          { id: 'mda-u1', name: bi("Undersecretary's Office", 'مكتب الوكيل'), roles: [{ id: 'mda-r1', name: bi('Undersecretary', 'الوكيل') }] },
          { id: 'mda-u2', name: bi('Strategy Directorate', 'إدارة الاستراتيجية'), roles: [{ id: 'mda-r2', name: bi('Director of Strategy', 'مدير الاستراتيجية') }] },
        ],
      },
      {
        id: 'pmo', name: bi('Programme Management Office', 'مكتب إدارة البرنامج'), short: bi('PMO', 'مكتب البرنامج'), color: '#1E49E2',
        units: [{ id: 'pmo-u1', name: bi('Delivery Assurance', 'ضمان التنفيذ'), roles: [{ id: 'pmo-r1', name: bi('Programme Director', 'مدير البرنامج') }] }],
      },
      { id: 'nda', name: bi('National Data Authority', 'الهيئة الوطنية للبيانات'), short: bi('Data Authority', 'هيئة البيانات'), color: '#7213EA', units: [] },
      { id: 'fin', name: bi('Finance Department', 'الإدارة المالية'), short: bi('Finance', 'المالية'), color: '#0A7CB5', units: [] },
      { id: 'ssc', name: bi('Shared Services Centre', 'مركز الخدمات المشتركة'), short: bi('Shared Services', 'الخدمات المشتركة'), color: '#C4157A', units: [] },
    ],
    lines: [
      { id: 'l1', from: 'pmo', to: 'mda-r1', type: 'reporting' },
      { id: 'l2', from: 'mda', to: 'ssc', type: 'governance' },
      { id: 'l3', from: 'nda', to: 'mda', type: 'governance' },
    ],
    phases: [
      { id: 'plan', name: bi('Plan', 'التخطيط') },
      { id: 'deliver', name: bi('Deliver', 'التنفيذ') },
      { id: 'operate', name: bi('Operate', 'التشغيل') },
    ],
    activities: [
      act('a1', 'plan', 'Approve programme charter', 'اعتماد ميثاق البرنامج', true),
      act('a2', 'plan', 'Define service priorities', 'تحديد أولويات الخدمات'),
      act('a3', 'plan', 'Approve annual budget', 'اعتماد الميزانية السنوية', true),
      act('a4', 'plan', 'Set data sharing standards', 'وضع معايير مشاركة البيانات', true),
      act('a5', 'plan', 'Maintain the integrated plan', 'إدارة الخطة المتكاملة'),
      act('a6', 'deliver', 'Procure technology vendors', 'التعاقد مع موردي التقنية', true),
      act('a7', 'deliver', 'Approve solution designs', 'اعتماد تصاميم الحلول', true),
      act('a8', 'deliver', 'Manage delivery risks', 'إدارة مخاطر التنفيذ'),
      act('a9', 'deliver', 'Classify and protect data', 'تصنيف البيانات وحمايتها'),
      act('a10', 'deliver', 'Report progress to leadership', 'رفع تقارير التقدم للقيادة'),
      act('a11', 'operate', 'Run the service desk', 'تشغيل مكتب الخدمة'),
      act('a12', 'operate', 'Monitor service performance', 'مراقبة أداء الخدمات'),
      act('a13', 'operate', 'Manage vendor contracts', 'إدارة عقود الموردين'),
      act('a14', 'operate', 'Handle data incidents', 'معالجة حوادث البيانات'),
    ],
    claims: {},
    claimMeta: {},
    resolved,
    notes: {},
    done: {},
    order: [],
    signoff: {},
    forums: [
      {
        id: 'sc', name: bi('Steering Committee', 'اللجنة التوجيهية'), cadence: 'monthly', chair: 'mda', members: ['mda', 'pmo', 'nda', 'fin'], escalatesTo: '',
        purpose: bi('Sets direction. Approves the charter, the budget and major changes.', 'تحدد التوجه وتعتمد الميثاق والميزانية والتغييرات الرئيسية.'),
      },
      {
        id: 'pb', name: bi('Programme Board', 'مجلس البرنامج'), cadence: 'biweekly', chair: 'pmo', members: ['pmo', 'fin', 'ssc'], escalatesTo: 'sc',
        purpose: bi('Tracks delivery, approves designs and settles issues between entities.', 'يتابع التنفيذ ويعتمد التصاميم ويحسم المسائل بين الجهات.'),
      },
      {
        id: 'dg', name: bi('Data Governance Council', 'مجلس حوكمة البيانات'), cadence: 'monthly', chair: 'nda', members: ['nda', 'ssc'], escalatesTo: 'sc',
        purpose: bi('Sets data standards and reviews data incidents.', 'يضع معايير البيانات ويراجع حوادثها.'),
      },
    ],
    // Two decisions are left for the room to place.
    placement: { a1: 'sc', a3: 'sc', a4: 'dg' },
    escalation: [
      { id: 'e1', name: bi('Working level', 'المستوى التشغيلي'), owner: 'pmo', days: 5 },
      { id: 'e2', name: bi('Programme level', 'مستوى البرنامج'), owner: 'pb', days: 10 },
      { id: 'e3', name: bi('Executive level', 'المستوى التنفيذي'), owner: 'sc', days: 20 },
    ],
    holders: { a1: 'mda-r1' },
    joint: {},
  }
  // Four entities have finished. Shared Services still has its cards to place.
  for (const e of p.entities) {
    if (e.id === 'ssc') continue
    p.claims[e.id] = sampleAnswers(p, e.id)!
    p.claimMeta[e.id] = Object.fromEntries(p.activities.map((a) => [a.id, now]))
  }
  return p
}
