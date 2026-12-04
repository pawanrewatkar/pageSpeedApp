import { describe as d, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { describe } from '@/lib/audit/describe';
import { auditExcelBlob, buildRows } from '@/lib/audit/report';
import type { AuditFinding } from '@/lib/audit/types';

const SHOT = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==';
const f = (check: string, device: AuditFinding['device'], data = {}): AuditFinding => ({
  ...describe({ check, ref: null, label: 'Instagram', section: 'footer', data }, { pageUrl: 'https://shop.com/', pageName: 'Homepage', device })!,
  shot: SHOT,
});

d('website audit report', () => {
  const rows = buildRows(
    [f('broken-link', 'desktop', { href: 'https://instagram.com/x', status: 404 }), f('broken-link', 'mobile', { href: 'https://instagram.com/x', status: 404 }), f('logo-small', 'desktop', { w: 60 })],
    [],
    ['https://shop.com/'],
  );

  it('merges devices and numbers rows in the user format', () => {
    expect(rows.map((r) => [r.id, r.priority, r.devices.join(',')])).toEqual([['bug_01', 'P1', 'desktop,mobile'], ['S_01', 'P1', 'desktop']]);
    expect(rows[0].description).toContain('footer section of the Home page');
  });

  it('writes Functional & UI, Suggestions and Screenshots tabs with links', async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await (await auditExcelBlob(rows, 'https://shop.com/')).arrayBuffer());
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Functional & UI', 'Suggestions', 'Screenshots']);
    const fui = wb.getWorksheet('Functional & UI')!;
    expect((fui.getRow(1).values as string[]).slice(1)).toEqual(['Defect ID', 'Page URL', 'Description', 'Evidence', 'Device', 'Browser', 'UI/Functional', 'Priority']);
    expect(fui.getCell('E2').value).toBe('Desktop / Mobile');
    expect(JSON.stringify(fui.getCell('D2').value)).toContain("#'Screenshots'!A2");
    expect(wb.getWorksheet('Screenshots')!.getImages()).toHaveLength(3);
  });

  it('includes only the tabs for the audits that were run', async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await (await auditExcelBlob(rows, 'https://shop.com/', { defects: true, suggestions: false })).arrayBuffer());
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Functional & UI', 'Screenshots']);
    expect(wb.getWorksheet('Screenshots')!.getImages()).toHaveLength(2);
  });
});

d('performance tab', () => {
  it('adds a Performance tab in the sheet layout when page speed is included', async () => {
    const { parsePsiResponse } = await import('@/lib/psi-parse');
    const { psiResponse } = await import('./fixtures');
    const url = 'https://shop.com/';
    const speed = [{ url, name: 'Homepage', id: '0', status: 'done' as const, errors: {}, mobile: parsePsiResponse(psiResponse(url), url, 'mobile', ''), desktop: parsePsiResponse(psiResponse(url), url, 'desktop', '') }];
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await (await auditExcelBlob([], url, { defects: true, suggestions: false }, speed)).arrayBuffer());
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Functional & UI', 'Performance', 'Screenshots']);
    const ws = wb.getWorksheet('Performance')!;
    expect(ws.getCell('F1').value).toBe('Speed');
    expect((ws.getRow(2).values as string[]).slice(1, 6)).toEqual(['Device', 'Metric', 'Observed Value', 'Expected Value', 'Status']);
    expect(ws.getCell('F3').value).toBe(42);
  });
});

d('accessibility tab', () => {
  it('adds an Accessibility tab with WCAG fields when selected', async () => {
    const f: AuditFinding = { check: 'a11y', key: 'a11y|color-contrast|u', kind: 'a11y', type: 'UI', module: 'Elements must meet minimum color contrast ratio thresholds', description: 'x', priority: 'P1', pageUrl: 'https://shop.com/', pageName: 'Homepage', device: 'desktop', a11y: { criterion: '1.4.3', level: 'AA', element: 'a.link', standard: 'Ensure contrast ≥ 4.5:1', current: '3 element(s) fail', fix: 'Increase contrast' } };
    const rows = buildRows([f], [], ['https://shop.com/']);
    expect(rows[0].id).toBe('A11Y_01');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await (await auditExcelBlob(rows, 'https://shop.com/', { defects: false, suggestions: false, a11y: true })).arrayBuffer());
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Accessibility', 'Screenshots']);
    const ws = wb.getWorksheet('Accessibility')!;
    expect([ws.getCell('C2').value, ws.getCell('D2').value, ws.getCell('G2').value]).toEqual(['1.4.3', 'AA', 'Ensure contrast ≥ 4.5:1']);
  });
});
