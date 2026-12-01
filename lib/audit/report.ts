import { describe } from './describe';
import { AUDIT_DEVICES, DEVICE_ORDER, type AuditDevice, type AuditFinding, type AuditRow } from './types';

const RANK = { P1: 0, P2: 1, P3: 2 } as const;

export interface PageMeta {
  pageUrl: string;
  pageName: string;
  device: AuditDevice;
  h1Size?: string;
}

/** Merges the same issue found on several devices into one row and numbers the rows. */
export function buildRows(findings: AuditFinding[], metas: PageMeta[], pageOrder: string[]): AuditRow[] {
  const all = [...findings];
  // Cross-page check: H1 size consistency (per device, first device with 2+ sizes).
  for (const d of DEVICE_ORDER) {
    const m = metas.filter((x) => x.device === d && x.h1Size);
    const sizes = new Set(m.map((x) => x.h1Size));
    if (m.length > 1 && sizes.size > 1) {
      const detail = m.map((x) => `${x.h1Size} on ${x.pageName}`).join(', ');
      const f = describe({ check: 'font-inconsistent', ref: null, label: '', section: 'page', data: { detail } }, { pageUrl: m[0].pageUrl, pageName: 'All pages', device: d });
      if (f) all.push({ ...f, key: 'font-inconsistent|site' });
      break;
    }
  }
  const map = new Map<string, AuditRow>();
  const pagesOf = new Map<string, { url: string; name: string }[]>();
  for (const f of all) {
    let row = map.get(f.key);
    if (!row) {
      row = { id: '', kind: f.kind, type: f.type, module: f.module, description: f.description, priority: f.priority, pageUrl: f.pageUrl, pageName: f.pageName, devices: [], shots: [] };
      map.set(f.key, row);
    }
    if (!(pagesOf.get(f.key) || pagesOf.set(f.key, []).get(f.key)!).some((p) => p.url === f.pageUrl)) pagesOf.get(f.key)!.push({ url: f.pageUrl, name: f.pageName });
    if (!row.devices.includes(f.device)) row.devices.push(f.device);
    if (RANK[f.priority] < RANK[row.priority]) row.priority = f.priority;
    if (f.shot && !row.shots.some((s) => s.device === f.device)) row.shots.push({ device: f.device, data: f.shot });
  }
  // Site-wide issues found on several pages: one row listing every page.
  for (const [key, row] of map) {
    const list = (pagesOf.get(key) || []).sort((a, b) => pageOrder.indexOf(a.url) - pageOrder.indexOf(b.url));
    if (list.length < 2) continue;
    const short = (n: string) => n.replace(/\s*page$/i, '') || 'Home';
    const names = list.map((p) => short(p.name)).join(', ');
    const first = short(row.pageName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    row.description = row.description.replace(new RegExp(`\\b([Tt])he ${first} page`, 'g'), (_m, t: string) => `${t === 'T' ? 'M' : 'm'}ultiple pages (${names})`);
    row.pageUrl = list.map((p) => p.url).join('\n');
    row.pageName = names;
  }
  const rows = [...map.values()];
  rows.forEach((r) => {
    r.devices.sort((a, b) => DEVICE_ORDER.indexOf(a) - DEVICE_ORDER.indexOf(b));
    r.shots.sort((a, b) => DEVICE_ORDER.indexOf(a.device) - DEVICE_ORDER.indexOf(b.device));
  });
  const pageIdx = (u: string) => (pageOrder.indexOf(u.split('\n')[0]) + 1 || 999);
  rows.sort((a, b) => pageIdx(a.pageUrl) - pageIdx(b.pageUrl) || RANK[a.priority] - RANK[b.priority]);
  let d = 0;
  let s = 0;
  for (const r of rows) r.id = r.kind === 'defect' ? `bug_${String(++d).padStart(2, '0')}` : `S_${String(++s).padStart(2, '0')}`;
  return rows;
}

export const deviceText = (r: AuditRow) => r.devices.map((d) => AUDIT_DEVICES[d].label).join(' / ');

const GREEN = 'FF0D904F';
const PRIORITY_FILL: Record<string, string> = { P1: 'FFFF0000', P2: 'FFFFFF00', P3: 'FFB6D7A8' };
const SHOT_HEIGHT = 380; // px in the Screenshots tab

/** Builds the audit Excel in the user's format: Functional & UI, Suggestions, Screenshots. */
export async function auditExcelBlob(rows: AuditRow[], site: string): Promise<Blob> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Website Health Analyzer – Website Audit';
  const defects = rows.filter((r) => r.kind === 'defect');
  const suggestions = rows.filter((r) => r.kind === 'suggestion');

  const sheet = (name: string, headers: string[], widths: number[]) => {
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = widths.map((width) => ({ width }));
    const h = ws.addRow(headers);
    h.eachCell((c) => {
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } };
      c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    });
    h.height = 22;
    return ws;
  };
  const fui = sheet('Functional & UI', ['Defect ID', 'Page URL', 'Description', 'Evidence', 'Device', 'Browser', 'UI/Functional', 'Priority'], [10, 33, 72, 30, 19, 13, 14, 10]);
  const sug = sheet('Suggestions', ['Sr. No.', 'Page/Module', 'Suggestions', 'Screenshot', 'Priority'], [9, 22, 64, 30, 10]);
  const shotsWs = sheet('Screenshots', ['Ref', 'Issue ID', 'Page URL', 'Device', 'Screenshot', 'Back'], [16, 10, 36, 10, 75, 16]);

  // Screenshot rows first, so issue rows can link to them.
  const firstShotRow = new Map<string, number>();
  const issueRowNo = new Map<string, number>();
  defects.forEach((r, i) => issueRowNo.set(r.id, i + 2));
  suggestions.forEach((r, i) => issueRowNo.set(r.id, i + 2));
  for (const r of rows) {
    for (const s of r.shots) {
      const d = AUDIT_DEVICES[s.device];
      const h = SHOT_HEIGHT;
      const w = Math.round((d.width / d.height) * h);
      const row = shotsWs.addRow([`${r.id}-${d.label}`, r.id, r.pageUrl, d.label, '']);
      const rowNo = row.number;
      if (!firstShotRow.has(r.id)) firstShotRow.set(r.id, rowNo);
      const back = row.getCell(6);
      back.value = { text: `← Back to ${r.id}`, hyperlink: `#'${r.kind === 'defect' ? 'Functional & UI' : 'Suggestions'}'!A${issueRowNo.get(r.id)}` };
      back.font = { color: { argb: 'FF1155CC' }, underline: true };
      row.height = h * 0.75 + 8;
      row.alignment = { vertical: 'top', wrapText: true };
      const img = wb.addImage({ base64: s.data, extension: 'jpeg' });
      shotsWs.addImage(img, { tl: { col: 4.05, row: rowNo - 1 + 0.05 }, ext: { width: w, height: h } });
    }
  }

  const evidence = (r: AuditRow) => {
    const row = firstShotRow.get(r.id);
    if (!row) return 'Not captured';
    return { text: r.shots.map((s) => `${AUDIT_DEVICES[s.device].label}- View screenshot`).join('\n'), hyperlink: `#'Screenshots'!A${row}` };
  };
  const style = (row: import('exceljs').Row, priorityCol: number, linkCol: number) => {
    row.alignment = { vertical: 'top', wrapText: true };
    const p = row.getCell(priorityCol);
    p.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PRIORITY_FILL[String(p.value)] } };
    p.font = { bold: true };
    p.alignment = { vertical: 'top', horizontal: 'center' };
    const l = row.getCell(linkCol);
    if (typeof l.value === 'object') l.font = { color: { argb: 'FF1155CC' }, underline: true };
  };
  for (const r of defects) style(fui.addRow([r.id, r.pageUrl, r.description, evidence(r), deviceText(r), 'Chrome', r.type, r.priority]), 8, 4);
  for (const r of suggestions) style(sug.addRow([r.id, r.module, `${r.description}\n\n${r.pageUrl}`, evidence(r), r.priority]), 5, 4);
  if (!defects.length) fui.addRow(['', site, 'No UI or functional defects were found by the automated checks.']);
  if (!suggestions.length) sug.addRow(['', '', 'No suggestions were found by the automated checks.']);

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
