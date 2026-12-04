import { describe } from './describe';
import { AUDIT_DEVICES, DEVICE_ORDER, type AuditDevice, type AuditFinding, type AuditRow } from './types';
import type { PageResult } from '@/lib/types';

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
      row = { id: '', check: f.check, a11y: f.a11y, kind: f.kind, type: f.type, module: f.module, description: f.description, priority: f.priority, pageUrl: f.pageUrl, pageName: f.pageName, devices: [], shots: [] };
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
  let a = 0;
  for (const r of rows) r.id = r.kind === 'defect' ? `bug_${String(++d).padStart(2, '0')}` : r.kind === 'a11y' ? `A11Y_${String(++a).padStart(2, '0')}` : `S_${String(++s).padStart(2, '0')}`;
  return rows;
}

export const deviceText = (r: AuditRow) => r.devices.map((d) => AUDIT_DEVICES[d].label).join(' / ');

const GREEN = 'FF0D904F';
const PRIORITY_FILL: Record<string, string> = { P1: 'FFFF0000', P2: 'FFFFFF00', P3: 'FFB6D7A8' };
const SHOT_HEIGHT = 380; // px in the Screenshots tab

/** Builds the audit Excel in the user's format: Functional & UI, Suggestions, Screenshots. */
/** Builds the audit Excel. Only the tabs for the audits that were run are included. */
export async function auditExcelBlob(allRows: AuditRow[], site: string, include: { defects: boolean; suggestions: boolean; a11y?: boolean } = { defects: true, suggestions: true }, speed?: PageResult[]): Promise<Blob> {
  const rows = allRows.filter((r) => (r.kind === 'defect' ? include.defects : r.kind === 'a11y' ? !!include.a11y : include.suggestions));
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Website Health Analyzer – Website Audit';
  const defects = rows.filter((r) => r.kind === 'defect');
  const suggestions = rows.filter((r) => r.kind === 'suggestion');
  const access = rows.filter((r) => r.kind === 'a11y');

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
  const fui = include.defects && sheet('Functional & UI', ['Defect ID', 'Page URL', 'Description', 'Evidence', 'Device', 'Browser', 'UI/Functional', 'Priority'], [10, 33, 72, 30, 19, 13, 14, 10]);
  const sug = include.suggestions && sheet('Suggestions', ['Sr. No.', 'Page/Module', 'Suggestions', 'Screenshot', 'Priority'], [9, 22, 64, 30, 10]);
  const acc = include.a11y && sheet('Accessibility', ['ID', 'Page URL', 'WCAG Criterion', 'Level', 'Issue', 'Element', 'WCAG Standard (required)', 'Current Implementation', 'How to Improve', 'Evidence', 'Device', 'Priority'], [10, 30, 13, 8, 30, 34, 40, 44, 44, 26, 16, 10]);
  if (speed?.some((p) => p.mobile || p.desktop)) performanceSheet(wb.addWorksheet('Performance'), speed);
  const shotsWs = sheet('Screenshots', ['Ref', 'Issue ID', 'Page URL', 'Device', 'Screenshot', 'Back'], [16, 10, 36, 10, 75, 16]);

  // Screenshot rows first, so issue rows can link to them.
  const firstShotRow = new Map<string, number>();
  const issueRowNo = new Map<string, number>();
  defects.forEach((r, i) => issueRowNo.set(r.id, i + 2));
  suggestions.forEach((r, i) => issueRowNo.set(r.id, i + 2));
  access.forEach((r, i) => issueRowNo.set(r.id, i + 2));
  for (const r of rows) {
    for (const s of r.shots) {
      const d = AUDIT_DEVICES[s.device];
      const h = SHOT_HEIGHT;
      const w = Math.round((d.width / d.height) * h);
      const row = shotsWs.addRow([`${r.id}-${d.label}`, r.id, r.pageUrl, d.label, '']);
      const rowNo = row.number;
      if (!firstShotRow.has(r.id)) firstShotRow.set(r.id, rowNo);
      const back = row.getCell(6);
      back.value = { text: `← Back to ${r.id}`, hyperlink: `#'${r.kind === 'defect' ? 'Functional & UI' : r.kind === 'a11y' ? 'Accessibility' : 'Suggestions'}'!A${issueRowNo.get(r.id)}` };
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
  if (fui) for (const r of defects) style(fui.addRow([r.id, r.pageUrl, r.description, evidence(r), deviceText(r), 'Chrome', r.type, r.priority]), 8, 4);
  if (sug) for (const r of suggestions) style(sug.addRow([r.id, r.module, `${r.description}\n\n${r.pageUrl}`, evidence(r), r.priority]), 5, 4);
  if (fui && !defects.length) fui.addRow(['', site, 'No UI or functional defects were found by the automated checks.']);
  if (sug && !suggestions.length) sug.addRow(['', '', 'No suggestions were found by the automated checks.']);
  if (acc) for (const r of access) style(acc.addRow([r.id, r.pageUrl, r.a11y?.criterion, r.a11y?.level, r.module, r.a11y?.element, r.a11y?.standard, r.a11y?.current, r.a11y?.fix, evidence(r), deviceText(r), r.priority]), 12, 10);
  if (acc && !access.length) acc.addRow(['', site, '', '', 'No WCAG A / AA accessibility violations were found by the automated checks.']);

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/** Excel list of all found pages (name, URL, type, selected). */
export async function pagesExcelBlob(pages: { url: string; name: string; pageType: string }[], selected: Set<string>, site: string): Promise<Blob> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Website Health Analyzer';
  const ws = wb.addWorksheet('Pages', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [{ width: 8 }, { width: 40 }, { width: 70 }, { width: 14 }, { width: 12 }];
  const h = ws.addRow(['Sr. No.', 'Page Name', 'Page URL', 'Page Type', 'Selected']);
  h.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } };
  });
  pages.forEach((p, i) => {
    const row = ws.addRow([i + 1, p.name, { text: p.url, hyperlink: p.url }, p.pageType[0].toUpperCase() + p.pageType.slice(1), selected.has(p.url) ? 'Yes' : 'No']);
    row.getCell(3).font = { color: { argb: 'FF1155CC' }, underline: true };
  });
  ws.addRow([]);
  ws.addRow(['', `Website: ${site}`, `Total pages found: ${pages.length}`]);
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

const SPEED_FILL = (s: number | null | undefined) => (s == null ? 'FFD9D9D9' : s >= 90 ? 'FF00FF00' : s >= 50 ? 'FFFBBC04' : 'FFFF0000');
const STATUS_TEXT: Record<string, [string, string]> = { pass: ['Pass', 'FF15803D'], warning: ['Warning', 'FFB45309'], fail: ['Fail', 'FFDC2626'], na: ['N/A', 'FF64748B'] };
const BLOCK_FILL = ['FF00FFFF', 'FFA4C2F4', 'FFA2C4C9', 'FFD9D2E9', 'FFFCE5CD'];

/** "Performance" tab in the user's sheet layout: one block per page, Mobile + Desktop metrics, Speed score. */
function performanceSheet(ws: import('exceljs').Worksheet, speed: PageResult[]) {
  ws.columns = [{ width: 11 }, { width: 34 }, { width: 16 }, { width: 15 }, { width: 11 }, { width: 12 }];
  const grey = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFF3F3F3' } };
  speed.filter((p) => p.mobile || p.desktop).forEach((p, i) => {
    const color = BLOCK_FILL[i % BLOCK_FILL.length];
    const title = ws.addRow([p.name]);
    ws.mergeCells(title.number, 1, title.number, 5);
    title.getCell(1).value = { text: `${p.name} – ${p.url}`, hyperlink: p.url };
    title.getCell(6).value = 'Speed';
    [1, 6].forEach((c) => {
      title.getCell(c).font = { bold: true };
      title.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
      title.getCell(c).alignment = { horizontal: 'center' };
    });
    for (const device of ['mobile', 'desktop'] as const) {
      const r = p[device];
      const head = ws.addRow(['Device', 'Metric', 'Observed Value', 'Expected Value', 'Status']);
      head.eachCell((c) => ((c.font = { bold: true }), (c.fill = grey)));
      if (!r) {
        ws.addRow([device === 'mobile' ? 'Mobile' : 'Desktop', p.errors[device] || 'Test failed']);
        continue;
      }
      const first = head.number + 1;
      for (const m of r.metrics) {
        const [label, argb] = STATUS_TEXT[m.status];
        const row = ws.addRow([device === 'mobile' ? 'Mobile' : 'Desktop', `${m.short} (${m.label})`, m.observed, m.expected, label]);
        row.eachCell((c) => (c.fill = grey));
        row.getCell(3).font = { bold: true };
        row.getCell(5).font = { bold: true, color: { argb } };
      }
      ws.mergeCells(first, 6, first + r.metrics.length - 1, 6);
      const score = ws.getCell(first, 6);
      score.value = r.score ?? 'N/A';
      score.font = { bold: true, size: 14 };
      score.alignment = { horizontal: 'center', vertical: 'middle' };
      score.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SPEED_FILL(r.score) } };
    }
    ws.addRow([]);
    ws.addRow([]);
  });
}
