export type OrgId = 'snap' | 'school' | 'sticker' | 'doc'

export const ORGS: Record<OrgId, { name: string; short: string; color: string; prefix: string }> = {
  snap: { name: 'Campus Print', short: 'Campus Print', color: '#0891B2', prefix: 'SP' },
  school: { name: 'JHAYCEE CAFE', short: 'JHAYCEE CAFE', color: '#16A34A', prefix: 'SM' },
  sticker: { name: 'MotoGear Hub', short: 'MotoGear Hub', color: '#EA580C', prefix: 'ST' },
  doc: { name: 'OffGrid', short: 'OffGrid', color: '#7C3AED', prefix: 'DP' },
}
export const ORG_IDS = Object.keys(ORGS) as OrgId[]

export const peso = (n: number) => '₱' + Math.round(n).toLocaleString('en-PH')
export const pesoK = (n: number) => (n >= 1e6 ? `₱${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `₱${(n / 1e3).toFixed(1)}k` : peso(n))

// deterministic pseudo-random
const rnd = (seed: number) => {
  const x = Math.sin(seed * 9301 + 49297) * 233280
  return x - Math.floor(x)
}

// Monthly sales estimates per business (₱). Midpoint drives every revenue figure in the app.
export type SalesRow = { org: OrgId; category: string; low: number; high: number; mid: number; perDay: number; perYear: number; rank: number; basis: string }
export const SALES: Record<OrgId, SalesRow> = {
  snap: { org: 'snap', category: 'Printing & school items', low: 56840, high: 56840, mid: 56840, perDay: 1895, perYear: 682080, rank: 2, basis: 'One home-based printing business; weakest data.' },
  school: { org: 'school', category: 'Coffee', low: 30000, high: 60000, mid: 45000, perDay: 1500, perYear: 540000, rank: 3, basis: 'Small café: 10–20 customers a day × ₱100 average spend (assumption).' },
  sticker: { org: 'sticker', category: 'Motorcycle parts & repair', low: 45000, high: 120000, mid: 82500, perDay: 2750, perYear: 990000, rank: 1, basis: 'Small repair-plus-parts shop projection from a startup guide.' },
  doc: { org: 'doc', category: 'Clothing', low: 20000, high: 50000, mid: 35000, perDay: 1167, perYear: 420000, rank: 4, basis: 'Small ukay-ukay stand figures used as a proxy for a small clothing shop.' },
}

// Each org swings around its own daily average in its own cycle. The latest 30 days are
// scaled so every org's 30-day total equals its monthly midpoint exactly.
const WAVE: Record<OrgId, [period: number, phase: number]> = { snap: [17, 0.4], school: [23, 2.6], sticker: [13, 4.4], doc: [29, 1.1] }
const MAX_DAYS = 120
const RAW: Record<OrgId, number[]> = Object.fromEntries(ORG_IDS.map((o, k) => {
  const [period, phase] = WAVE[o]
  const vals = Array.from({ length: MAX_DAYS }, (_, back) => SALES[o].perDay * (1 + 0.18 * Math.sin((2 * Math.PI * -back) / period + phase)) * (0.9 + rnd(back * 7 + k) * 0.2))
  const scale = SALES[o].mid / vals.slice(0, 30).reduce((s, v) => s + v, 0)
  return [o, vals.map((v) => v * scale)]
})) as Record<OrgId, number[]>

export function revenueSeries(days: number) {
  const rows: Array<Record<string, number | string>> = []
  const end = new Date('2026-10-04')
  for (let back = 0; back < Math.min(days, MAX_DAYS); back++) {
    const d = new Date(end)
    d.setDate(end.getDate() - back)
    const row: Record<string, number | string> = { date: d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }) }
    ORG_IDS.forEach((o) => { row[o] = Math.round(RAW[o][back]) })
    rows.push(row)
  }
  return rows.reverse()
}

export const PAYMENTS = [
  { name: 'GCash', value: 48, color: '#DC2626' },
  { name: 'Maya', value: 21, color: '#171717' },
  { name: 'Card', value: 13, color: '#A8A29E' },
  { name: 'Cash', value: 18, color: '#F87171' },
]

export const TOP_PRODUCTS: { name: string; org: OrgId; revenue: number }[] = [
  { name: 'Oil change & tune-up', org: 'sticker', revenue: 31500 },
  { name: 'Document & photo printing', org: 'snap', revenue: 24600 },
  { name: 'School supply bundles', org: 'snap', revenue: 18900 },
  { name: 'Brake pads & parts', org: 'sticker', revenue: 18200 },
  { name: 'Ukay-ukay tops', org: 'doc', revenue: 15400 },
  { name: 'Iced Spanish Latte', org: 'school', revenue: 14200 },
  { name: 'Native Barako Brew', org: 'school', revenue: 9800 },
  { name: 'Brown Sugar Milk Tea', org: 'school', revenue: 7600 },
]

export type Status = 'Pending' | 'Designing' | 'Printing' | 'Ready' | 'Completed' | 'Cancelled'
export const ORDERS: { id: string; org: OrgId; customer: string; status: Status; total: number; date: string; pay: string }[] = [
  { id: 'SP123456', org: 'snap', customer: 'Maria Santos', status: 'Ready', total: 1280, date: 'Oct 4, 10:42 AM', pay: 'GCash' },
  { id: 'ST884120', org: 'sticker', customer: 'Juan Dela Cruz', status: 'Printing', total: 4650, date: 'Oct 4, 10:15 AM', pay: 'Maya' },
  { id: 'SM550301', org: 'school', customer: 'St. Joseph Academy', status: 'Completed', total: 38900, date: 'Oct 4, 9:58 AM', pay: 'Card' },
  { id: 'DP210778', org: 'doc', customer: 'Angelica Reyes', status: 'Completed', total: 345, date: 'Oct 4, 9:30 AM', pay: 'Cash' },
  { id: 'SP123447', org: 'snap', customer: 'Paolo Mendoza', status: 'Pending', total: 760, date: 'Oct 4, 9:12 AM', pay: 'GCash' },
  { id: 'ST884109', org: 'sticker', customer: 'Kainan ni Aling Nena', status: 'Designing', total: 2980, date: 'Oct 3, 6:40 PM', pay: 'GCash' },
  { id: 'SM550288', org: 'school', customer: 'Liza Bautista', status: 'Completed', total: 2140, date: 'Oct 3, 5:22 PM', pay: 'Maya' },
  { id: 'DP210760', org: 'doc', customer: 'Ramon Villanueva', status: 'Cancelled', total: 520, date: 'Oct 3, 4:05 PM', pay: 'Cash' },
  { id: 'SP123430', org: 'snap', customer: 'Kristine Garcia', status: 'Completed', total: 2450, date: 'Oct 3, 2:48 PM', pay: 'Card' },
  { id: 'ST884095', org: 'sticker', customer: 'Barangay San Isidro', status: 'Completed', total: 8800, date: 'Oct 3, 11:20 AM', pay: 'Cash' },
]

export type Stock = { item: string; org: OrgId; sku: string; qty: number; reorder: number; unit: string }
export const INVENTORY: Stock[] = [
  { item: 'Glossy Photo Paper 4R (pack/100)', org: 'snap', sku: 'PAP-4R-GL', qty: 6, reorder: 20, unit: 'packs' },
  { item: 'Epson 664 Ink — Cyan', org: 'snap', sku: 'INK-664-C', qty: 9, reorder: 12, unit: 'bottles' },
  { item: 'Tarpaulin Roll 10oz 4ft', org: 'sticker', sku: 'BNR-10-4', qty: 2, reorder: 6, unit: 'rolls' },
  { item: 'Vinyl Sticker Matte A3', org: 'sticker', sku: 'VNL-A3-MT', qty: 140, reorder: 100, unit: 'sheets' },
  { item: 'Bond Paper A4 70gsm (ream)', org: 'doc', sku: 'PAP-A4-70', qty: 18, reorder: 25, unit: 'reams' },
  { item: 'Laminating Film A4', org: 'doc', sku: 'LAM-A4-125', qty: 340, reorder: 200, unit: 'pcs' },
  { item: 'Mongol Pencil #2 (box/12)', org: 'school', sku: 'SCH-PEN-M2', qty: 3, reorder: 30, unit: 'boxes' },
  { item: 'Notebook 80 lvs Yellow Pad', org: 'school', sku: 'SCH-NB-80', qty: 420, reorder: 150, unit: 'pcs' },
  { item: 'Crayola Crayons 16s', org: 'school', sku: 'SCH-CRY-16', qty: 44, reorder: 50, unit: 'boxes' },
]
export const stockStatus = (s: Stock) => (s.qty <= s.reorder * 0.35 ? 'Critical' : s.qty < s.reorder ? 'Low' : 'OK')

export const MATERIAL_USAGE = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep'].map((m, i) => ({
  month: m,
  paper: Math.round(310 + rnd(i) * 120 + (i === 4 ? 160 : 0)),
  ink: Math.round(42 + rnd(i + 20) * 18),
  banner: Math.round(18 + rnd(i + 40) * 14 + (i === 1 ? 10 : 0)),
}))

export const SUPPLIERS = [
  { name: 'Nationwide Paper Corp.', po: 'PO-2026-0418', items: 'Photo & bond paper', status: 'In transit', cost: 312.5, eta: 'Oct 6' },
  { name: 'InkLand Trading (Binondo)', po: 'PO-2026-0415', items: 'Epson / Canon ink', status: 'Delivered', cost: 389, eta: 'Oct 2' },
  { name: 'BannerPro Manila', po: 'PO-2026-0412', items: 'Tarp rolls 10oz/13oz', status: 'Delayed', cost: 2450, eta: 'Oct 8' },
  { name: 'Dong-A School Supply', po: 'PO-2026-0409', items: 'Pencils, crayons', status: 'Delivered', cost: 64, eta: 'Sep 30' },
]

export const MOVEMENTS = [
  { t: 'Oct 4, 10:02', item: 'Glossy Photo Paper 4R', dir: 'out', qty: 4, by: 'Ana Cruz', note: 'Job SP123456' },
  { t: 'Oct 4, 08:40', item: 'Bond Paper A4 70gsm', dir: 'in', qty: 40, by: 'Mark Lim', note: 'PO-2026-0410' },
  { t: 'Oct 3, 17:15', item: 'Tarpaulin Roll 10oz 4ft', dir: 'out', qty: 1, by: 'Rico Tan', note: 'Job ST884095' },
  { t: 'Oct 3, 13:30', item: 'Epson 664 Ink — Cyan', dir: 'in', qty: 24, by: 'Mark Lim', note: 'PO-2026-0415' },
  { t: 'Oct 3, 09:10', item: 'Mongol Pencil #2', dir: 'out', qty: 27, by: 'Joy Ramos', note: 'Bundle SM550301' },
]

export type Job = { code: string; org: OrgId; title: string; staff: string; due: string; inStage: string; stage: Status; rush?: boolean }
export const JOBS: Job[] = [
  { code: 'ST884131', org: 'sticker', title: 'Birthday tarp 2×3 ft', staff: 'Rico Tan', due: 'Oct 4, 5 PM', inStage: '18m', stage: 'Pending' },
  { code: 'SP123462', org: 'snap', title: '40 pcs 4R glossy', staff: 'Unassigned', due: 'Oct 4, 3 PM', inStage: '6m', stage: 'Pending', rush: true },
  { code: 'DP210791', org: 'doc', title: 'Thesis — hardbound ×3', staff: 'Liza Ong', due: 'Oct 5, 12 PM', inStage: '42m', stage: 'Pending' },
  { code: 'ST884109', org: 'sticker', title: 'Menu stickers, die-cut', staff: 'Carla Diaz', due: 'Oct 5, 10 AM', inStage: '1h 24m', stage: 'Designing' },
  { code: 'SP123451', org: 'snap', title: 'Wedding album layout', staff: 'Ana Cruz', due: 'Oct 6', inStage: '3h 10m', stage: 'Designing' },
  { code: 'ST884120', org: 'sticker', title: 'Store banner 4×8 ft', staff: 'Rico Tan', due: 'Oct 4, 4 PM', inStage: '35m', stage: 'Printing', rush: true },
  { code: 'DP210785', org: 'doc', title: '300 pp. B&W + spiral', staff: 'Liza Ong', due: 'Oct 4, 2 PM', inStage: '22m', stage: 'Printing' },
  { code: 'SM550312', org: 'school', title: 'Grade 2 bundle ×25', staff: 'Joy Ramos', due: 'Oct 5', inStage: '55m', stage: 'Printing' },
  { code: 'SP123456', org: 'snap', title: '12 pcs 5R matte', staff: 'Ana Cruz', due: 'Oct 4, 1 PM', inStage: '1h 05m', stage: 'Ready' },
  { code: 'DP210778', org: 'doc', title: 'ID lamination ×20', staff: 'Liza Ong', due: 'Oct 4', inStage: '2h', stage: 'Completed' },
  { code: 'SM550301', org: 'school', title: 'St. Joseph bulk order', staff: 'Joy Ramos', due: 'Oct 4', inStage: '—', stage: 'Completed' },
]

export const USERS = [
  { name: 'Ramon Aquino', email: 'ramon@printhub.ph', org: 'All organizations', role: 'Super Admin', status: 'Active', last: 'Just now' },
  { name: 'Ana Cruz', email: 'ana.cruz@snapprint.ph', org: 'SnapPrintPH', role: 'Staff', status: 'Active', last: '12m ago' },
  { name: 'Joy Ramos', email: 'joy@jhayceecafe.ph', org: 'JHAYCEE CAFE', role: 'Staff', status: 'Active', last: '40m ago' },
  { name: 'Rico Tan', email: 'rico@motogearhub.ph', org: 'MotoGear Hub', role: 'Staff', status: 'Active', last: '5m ago' },
  { name: 'Liza Ong', email: 'liza@offgrid.ph', org: 'OffGrid', role: 'Staff', status: 'Active', last: '1h ago' },
  { name: 'Maria Santos', email: 'maria.santos@gmail.com', org: 'SnapPrintPH', role: 'Customer', status: 'Active', last: '2h ago' },
  { name: 'Carla Diaz', email: 'carla@motogearhub.ph', org: 'MotoGear Hub', role: 'Staff', status: 'Invited', last: '—' },
  { name: 'Ramon Villanueva', email: 'rvilla@yahoo.com', org: 'OffGrid', role: 'Customer', status: 'Suspended', last: '14d ago' },
]

export const AUDIT = [
  { t: 'Oct 4, 10:44 AM', who: 'Ramon Aquino', action: 'Created purchase order', target: 'PO-2026-0419 · Glossy 4R ×30' },
  { t: 'Oct 4, 10:16 AM', who: 'Rico Tan', action: 'Moved job to Printing', target: 'ST884120' },
  { t: 'Oct 4, 09:02 AM', who: 'Ramon Aquino', action: 'Invited user', target: 'carla@motogearhub.ph → Staff' },
  { t: 'Oct 3, 06:30 PM', who: 'Liza Ong', action: 'Cancelled order', target: 'DP210760 · customer request' },
  { t: 'Oct 3, 03:11 PM', who: 'Ramon Aquino', action: 'Suspended account', target: 'rvilla@yahoo.com' },
  { t: 'Oct 3, 11:48 AM', who: 'Joy Ramos', action: 'Updated price', target: 'Grade 4 Bundle ₱1,450 → ₱1,520' },
]
