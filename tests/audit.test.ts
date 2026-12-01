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
});
