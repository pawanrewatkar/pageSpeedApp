import type { PageResult } from '@/lib/types';
import { impactOf } from './impact';
import { deviceText } from './report';
import { AUDIT_DEVICES, type AuditDevice, type AuditRow } from './types';

const C = { ink: '1E293B', muted: '64748B', line: 'E2E8F0', brand: '4F46E5', soft: 'EEF2FF', link: '1155CC', P1: 'EF4444', P2: 'F59E0B', P3: '22C55E' };
const FONT = 'Calibri';
const W = 13.33;

export interface PptInput {
  site: string;
  rows: AuditRow[];
  devices: AuditDevice[];
  pages: { url: string; name: string }[];
  ran: { defects: boolean; suggestions: boolean };
  speed?: PageResult[];
  date: Date;
}

type Slide = ReturnType<InstanceType<typeof import('pptxgenjs').default>['addSlide']>;
type Plan = { kind: string; build: (s: Slide) => void };

const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

/** Builds the Website Health PowerPoint report (P1 → P2 → P3, optional Page Speed). */
export async function auditPptBlob(input: PptInput): Promise<Blob> {
  const Pptx = (await import('pptxgenjs')).default;
  const pptx = new Pptx();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = `Website Health Report – ${input.site}`;
  pptx.company = 'Website Health Analyzer';

  const host = new URL(input.site).hostname;
  const defects = input.rows.filter((r) => r.kind === 'defect');
  const sugg = input.rows.filter((r) => r.kind === 'suggestion');
  const by = (p: string) => defects.filter((r) => r.priority === p);
  const [p1, p2, p3] = [by('P1'), by('P2'), by('P3')];
  const speedPages = (input.speed || []).filter((p) => p.mobile || p.desktop);

  // ---- 1. Plan every slide first so internal links know their target slide numbers.
  const plan: Plan[] = [];
  const at = new Map<string, number>(); // section / row id -> slide number (1-based)
  const add = (kind: string, build: Plan['build'], ids: string[] = []) => {
    plan.push({ kind, build });
    for (const id of ids) if (!at.has(id)) at.set(id, plan.length);
  };
  const header = (s: Slide, title: string, color = C.brand) => {
    s.background = { color: 'FFFFFF' };
    s.addShape('rect', { x: 0, y: 0, w: W, h: 0.95, fill: { color: 'F8FAFC' } });
    s.addShape('rect', { x: 0, y: 0, w: 0.18, h: 0.95, fill: { color } });
    s.addShape('ellipse', { x: W - 1.6, y: -0.9, w: 2.4, h: 2.4, fill: { color, transparency: 88 }, line: { color, transparency: 100 } });
    s.addText(title, { x: 0.45, y: 0.17, w: W - 2.4, h: 0.62, fontFace: FONT, fontSize: 26, bold: true, color: C.ink });
    s.addShape('line', { x: 0, y: 0.95, w: W, h: 0, line: { color: C.line, width: 1 } });
    s.addText(`Website Health Report · ${host}`, { x: 0.45, y: 7.05, w: 8, h: 0.3, fontFace: FONT, fontSize: 9, color: C.muted });
    s.addText(String(slideNo), { x: W - 0.9, y: 7.0, w: 0.5, h: 0.35, align: 'right', fontFace: FONT, fontSize: 10, bold: true, color });
  };
  let slideNo = 0;
  // Full-colour section divider (big count + meaning of the priority).
  const divider = (id: string, title: string, count: number | string, note: string, color: string) =>
    add('divider', (s) => {
      s.background = { color };
      s.addShape('ellipse', { x: 8.6, y: -1.4, w: 6.5, h: 6.5, fill: { color: 'FFFFFF', transparency: 88 }, line: { color: 'FFFFFF', transparency: 100 } });
      s.addShape('ellipse', { x: 10.4, y: 4.4, w: 4, h: 4, fill: { color: 'FFFFFF', transparency: 92 }, line: { color: 'FFFFFF', transparency: 100 } });
      s.addText(String(count), { x: 0.9, y: 1.5, w: 5, h: 2, fontFace: FONT, fontSize: 120, bold: true, color: 'FFFFFF' });
      s.addText(title, { x: 0.9, y: 3.6, w: 10, h: 0.9, fontFace: FONT, fontSize: 40, bold: true, color: 'FFFFFF' });
      s.addText(note, { x: 0.9, y: 4.5, w: 9, h: 1, fontFace: FONT, fontSize: 18, color: 'FFFFFF', transparency: 10 });
    }, [id]);
  const link = (text: string, target: { url?: string; slide?: number }, size = 11) => ({ text, options: { hyperlink: target.url ? { url: target.url } : { slide: target.slide! }, color: C.link, underline: { style: 'sng' as const }, fontSize: size } });
  const pageLinks = (r: AuditRow, size = 11) =>
    r.pageUrl.split('\n').flatMap((u, i, a) => [link(u, { url: u }, size), ...(i < a.length - 1 ? [{ text: '\n', options: { fontSize: size } }] : [])]);
  const shotLinks = (r: AuditRow, size = 11) =>
    r.shots.flatMap((sh, i) => [link(`${AUDIT_DEVICES[sh.device].label} – View screenshot`, { slide: at.get(`shot:${r.id}:${sh.device}`)! }, size), ...(i < r.shots.length - 1 ? [{ text: '   ', options: { fontSize: size } }] : [])]);

  // Title
  add('title', (s) => {
    s.background = { color: '1E1B4B' };
    s.addShape('ellipse', { x: 8.2, y: -2.2, w: 7.5, h: 7.5, fill: { color: '6366F1', transparency: 55 }, line: { color: '6366F1', transparency: 100 } });
    s.addShape('ellipse', { x: 10.6, y: 3.6, w: 4.6, h: 4.6, fill: { color: 'EC4899', transparency: 60 }, line: { color: 'EC4899', transparency: 100 } });
    s.addShape('ellipse', { x: 7.4, y: 4.6, w: 2.2, h: 2.2, fill: { color: '22D3EE', transparency: 55 }, line: { color: '22D3EE', transparency: 100 } });
    s.addShape('rect', { x: 0.9, y: 1.9, w: 1.2, h: 0.08, fill: { color: '22D3EE' } });
    s.addText('WEBSITE HEALTH REPORT', { x: 0.9, y: 2.05, w: 9, h: 0.5, fontFace: FONT, fontSize: 16, bold: true, color: 'A5B4FC', charSpacing: 4 });
    s.addText(host, { x: 0.9, y: 2.55, w: 9, h: 1.2, fontFace: FONT, fontSize: 48, bold: true, color: 'FFFFFF' });
    const lw = Math.min(8, 0.6 + input.site.length * 0.12);
    s.addShape('roundRect', { x: 0.9, y: 3.72, w: lw, h: 0.48, fill: { color: 'E0E7FF' }, line: { color: 'E0E7FF' }, rectRadius: 0.24 });
    s.addText([link(input.site, { url: input.site }, 15)], { x: 0.9, y: 3.72, w: lw, h: 0.48, align: 'center', valign: 'middle', fontFace: FONT });
    const chip = (t: string, x: number, w: number) => {
      s.addShape('roundRect', { x, y: 4.55, w, h: 0.5, fill: { color: 'FFFFFF', transparency: 85 }, line: { color: 'FFFFFF', transparency: 70 }, rectRadius: 0.25 });
      s.addText(t, { x, y: 4.55, w, h: 0.5, align: 'center', fontFace: FONT, fontSize: 13, color: 'FFFFFF' });
    };
    chip(input.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), 0.9, 2.1);
    chip(input.devices.map((d) => AUDIT_DEVICES[d].label).join(' · '), 3.15, 2.9);
    chip(`${input.pages.length} page(s)`, 6.2, 1.6);
    s.addText('Prepared with Website Health Analyzer', { x: 0.9, y: 6.6, w: 9, h: 0.4, fontFace: FONT, fontSize: 12, color: 'A5B4FC' });
  });

  // Contents (filled after planning)
  const sections: [string, string][] = [['summary', 'Executive summary'], ['scope', 'What we audited']];
  if (input.ran.defects) sections.push(['P1', `P1 – Critical issues (${p1.length})`], ['P2', `P2 – Important issues (${p2.length})`], ['P3', `P3 – Minor issues (${p3.length})`]);
  if (input.ran.suggestions) sections.push(['sugg', `Suggestions (${sugg.length})`]);
  if (speedPages.length) sections.push(['speed', 'Page speed results']);
  sections.push(['next', 'Next steps']);
  add('toc', (s) => {
    header(s, 'Contents');
    s.addText(
      sections.map(([id, label], i) => ({ ...link(`${i + 1}.  ${label}`, { slide: at.get(id) || 1 }, 20), options: { ...link('', { slide: at.get(id) || 1 }, 20).options, breakLine: true } })),
      { x: 0.8, y: 1.3, w: 11, h: 5.2, fontFace: FONT, valign: 'top', paraSpaceAfter: 10 },
    );
  });

  // Executive summary with priority pie
  add('summary', (s) => {
    header(s, 'Executive summary');
    const total = defects.length;
    const [health, hColor] = p1.length ? ['Needs urgent attention', C.P1] : p2.length ? ['Needs improvement', C.P2] : ['Good', C.P3];
    const cards: [string, number, string, string][] = [
      ['Total issues', total, '4F46E5', 'EEF2FF'],
      ['P1 Critical', p1.length, 'DC2626', 'FEF2F2'],
      ['P2 Important', p2.length, 'D97706', 'FFFBEB'],
      ['P3 Minor', p3.length, '16A34A', 'F0FDF4'],
      ...(input.ran.suggestions ? ([['Suggestions', sugg.length, '7C3AED', 'F5F3FF']] as [string, number, string, string][]) : []),
    ];
    const cw = (6.3 - (cards.length - 1) * 0.15) / cards.length;
    cards.forEach(([label, n, col, bg], i) => {
      const x = 0.45 + i * (cw + 0.15);
      s.addShape('roundRect', { x, y: 1.3, w: cw, h: 1.75, fill: { color: bg }, line: { color: col, width: 1.25 }, rectRadius: 0.12, shadow: { type: 'outer', blur: 6, offset: 2, angle: 90, color: '000000', opacity: 0.12 } });
      s.addShape('rect', { x, y: 1.3, w: cw, h: 0.1, fill: { color: col } });
      s.addText(String(n), { x, y: 1.5, w: cw, h: 0.95, align: 'center', fontFace: FONT, fontSize: 40, bold: true, color: col });
      s.addText(label, { x, y: 2.45, w: cw, h: 0.45, align: 'center', fontFace: FONT, fontSize: 12, bold: true, color: C.ink });
    });
    s.addShape('roundRect', { x: 0.45, y: 3.35, w: 6.3, h: 1.1, fill: { color: hColor, transparency: 88 }, line: { color: hColor, width: 1.25 }, rectRadius: 0.12 });
    s.addText([{ text: 'Overall health  ', options: { fontSize: 14, color: C.muted } }, { text: health, options: { fontSize: 22, bold: true, color: hColor } }], { x: 0.7, y: 3.35, w: 6, h: 1.1, fontFace: FONT, valign: 'middle' });
    s.addText(
      [
        { text: `${input.pages.length} page(s) audited on ${input.devices.map((d) => AUDIT_DEVICES[d].label).join(', ')}.`, options: { bullet: true, breakLine: true } },
        { text: 'Fix P1 issues first – they block users or hurt trust and sales.', options: { bullet: true, breakLine: true } },
        { text: 'Each issue slide explains the impact and the recommended fix.', options: { bullet: true } },
      ],
      { x: 0.45, y: 4.7, w: 6.3, h: 1.8, fontFace: FONT, fontSize: 13, color: C.ink, valign: 'top' },
    );
    if (total) {
      s.addChart('doughnut', [{ name: 'Priority', labels: ['P1 Critical', 'P2 Important', 'P3 Minor'], values: [p1.length, p2.length, p3.length] }], {
        x: 7.0, y: 1.15, w: 5.9, h: 5.6, holeSize: 55, chartColors: [C.P1, C.P2, C.P3], showPercent: true, showLegend: true, legendPos: 'b', legendFontSize: 13, dataLabelColor: 'FFFFFF', dataLabelFontSize: 13, showTitle: true, title: 'Issues by priority', titleFontSize: 16, titleColor: C.ink,
      });
    } else {
      s.addText('No defects were found by the automated checks.', { x: 6.4, y: 3, w: 6, h: 1, fontFace: FONT, fontSize: 18, color: '15803D' });
    }
  }, ['summary']);

  // What we audited + issues by page
  add('scope', (s) => {
    header(s, 'What we audited');
    const items = [
      input.ran.defects && 'UI audit – layout, responsiveness, typography, colour contrast, images and heading structure',
      input.ran.defects && 'Functional audit – links, navigation menu, forms and newsletter, script errors, page loading',
      input.ran.suggestions && 'Suggestions – improvements to engage users and increase conversions',
      speedPages.length && 'Page speed – Google PageSpeed Insights (Lighthouse) on Mobile and Desktop',
    ].filter(Boolean) as string[];
    s.addText(
      [
        ...items.map((t) => ({ text: t, options: { bullet: true, fontSize: 15, color: C.ink, breakLine: true } })),
        { text: ' ', options: { breakLine: true } },
        { text: `Devices: ${input.devices.map((d) => AUDIT_DEVICES[d].label).join(', ')} · Browser: Chrome · Pop-ups closed automatically`, options: { fontSize: 13, color: C.muted, breakLine: true } },
        { text: 'Pages audited:', options: { fontSize: 13, bold: true, color: C.ink, breakLine: true } },
        ...input.pages.slice(0, 12).flatMap((p) => [{ ...link(`${p.name} – ${p.url}`, { url: p.url }, 12), options: { ...link('', { url: p.url }, 12).options, breakLine: true } }]),
        ...(input.pages.length > 12 ? [{ text: `…and ${input.pages.length - 12} more`, options: { fontSize: 12, color: C.muted } }] : []),
      ],
      { x: 0.6, y: 1.2, w: 6.6, h: 5.7, fontFace: FONT, valign: 'top' },
    );
    const perPage = input.pages.map((p) => defects.filter((r) => r.pageUrl.split('\n').includes(p.url)).length);
    if (defects.length) {
      s.addChart('bar', [{ name: 'Issues', labels: input.pages.map((p) => p.name.slice(0, 18)), values: perPage }], {
        x: 7.4, y: 1.2, w: 5.5, h: 5.5, barDir: 'bar', chartColors: [C.brand], showValue: true, showTitle: true, title: 'Issues per page', titleFontSize: 14, catAxisLabelFontSize: 10, valAxisHidden: true, valGridLine: { style: 'none' },
      });
    }
  }, ['scope']);

  // P1 / P2: one issue per slide
  const issueSlide = (r: AuditRow) =>
    add('issue', (s) => {
      const col = C[r.priority as 'P1' | 'P2'];
      header(s, `${r.id} · ${r.module}`, col);
      s.addShape('roundRect', { x: W - 1.6, y: 0.35, w: 1.1, h: 0.5, fill: { color: col }, rectRadius: 0.1 });
      s.addText(r.priority, { x: W - 1.6, y: 0.35, w: 1.1, h: 0.5, align: 'center', fontFace: FONT, fontSize: 16, bold: true, color: 'FFFFFF' });
      const { impact, fix } = impactOf(r.check);
      const hasShot = r.shots.length > 0;
      const tw = hasShot ? 7.35 : W - 0.9;
      const card = (y: number, h: number, label: string, text: string, col: string, bg: string, size: number) => {
        s.addShape('roundRect', { x: 0.45, y, w: tw, h, fill: { color: bg }, line: { color: bg }, rectRadius: 0.08 });
        s.addShape('rect', { x: 0.45, y, w: 0.09, h, fill: { color: col } });
        s.addText([{ text: label.toUpperCase(), options: { bold: true, fontSize: 10, color: col, charSpacing: 1, breakLine: true } }, { text, options: { fontSize: size, color: C.ink } }], { x: 0.65, y, w: tw - 0.3, h, fontFace: FONT, valign: 'top', margin: 6 });
      };
      const dl = r.description.length;
      card(1.15, 2.25, 'The issue', r.description, col, 'F1F5F9', dl > 520 ? 11 : dl > 380 ? 12 : 13);
      card(3.5, 1.0, 'Impact on the website', impact, 'DC2626', 'FEF2F2', 12);
      card(4.6, 1.0, 'Recommended fix', fix, '16A34A', 'F0FDF4', 12);
      s.addText(
        [
          { text: `${deviceText(r)}  ·  Chrome  ·  ${r.type}`, options: { fontSize: 11, bold: true, color: C.muted, breakLine: true } },
          ...pageLinks(r, 10),
          ...(hasShot ? [{ text: '\n', options: { fontSize: 10 } }, ...shotLinks(r, 10)] : []),
        ],
        { x: 0.45, y: 5.7, w: tw, h: 1.3, fontFace: FONT, valign: 'top' },
      );
      if (hasShot) {
        const sh = r.shots[0];
        const d = AUDIT_DEVICES[sh.device];
        const w = Math.min(4.75, (d.width / d.height) * 5.3);
        const ih = (w / d.width) * d.height;
        const x = 8.05 + (4.85 - w) / 2;
        s.addShape('roundRect', { x: x - 0.08, y: 1.07, w: w + 0.16, h: ih + 0.16, fill: { color: 'FFFFFF' }, line: { color: C.line, width: 1 }, rectRadius: 0.06, shadow: { type: 'outer', blur: 10, offset: 3, angle: 90, color: '000000', opacity: 0.18 } });
        s.addImage({ data: `data:image/jpeg;base64,${sh.data}`, x, y: 1.15, w, h: ih, hyperlink: { slide: at.get(`shot:${r.id}:${sh.device}`)! } });
        s.addText(`${AUDIT_DEVICES[sh.device].label} · click to enlarge`, { x: 8.05, y: 1.3 + ih, w: 4.85, h: 0.3, align: 'center', fontFace: FONT, fontSize: 9, italic: true, color: C.muted });
      }
    }, [r.id]);

  if (input.ran.defects) {
    if (p1.length) {
      divider('P1', 'P1 – Critical issues', p1.length, 'Issues that block users, break features or hurt trust and sales. Fix these first.', 'DC2626');
      p1.forEach(issueSlide);
    }
    if (p2.length) {
      divider('P2', 'P2 – Important issues', p2.length, 'Usability, accessibility and mobile problems that reduce the quality of the experience.', 'D97706');
      p2.forEach(issueSlide);
    }
    if (p3.length) divider('P3', 'P3 – Minor issues', p3.length, 'Small improvements to polish the website. Plan them in the next maintenance cycle.', '16A34A');
  }

  // P3 and suggestions: compact tables with links
  const table = (title: string, id: string, rows: AuditRow[], color: string, suggestion: boolean) =>
    chunk(rows, 4).forEach((part, i) =>
      add('table', (s) => {
        header(s, `${title}${i ? ' (continued)' : ''}`, color);
        const head = (suggestion ? ['ID', 'Page / Module', 'Suggestion', 'Evidence', 'Priority'] : ['ID', 'Page URL', 'Issue', 'Evidence', 'Device']).map((t) => ({ text: t, options: { bold: true, color: 'FFFFFF', fill: { color: '0D904F' } } }));
        const body = part.map((r) => [
          { text: r.id },
          suggestion ? { text: r.module } : { text: pageLinks(r, 10) },
          { text: suggestion ? `${r.description}\n${r.pageUrl.split('\n')[0]}` : r.description },
          { text: r.shots.length ? shotLinks(r, 10) : 'Not captured' },
          { text: suggestion ? r.priority : deviceText(r) },
        ]);
        s.addTable([head, ...body] as never, { x: 0.4, y: 1.1, w: W - 0.8, colW: [0.8, 2.6, 6.2, 1.6, 1.33], fontFace: FONT, fontSize: 10, color: C.ink, border: { type: 'solid', color: C.line, pt: 0.75 }, valign: 'top', autoPage: false });
      }, i === 0 ? [id, ...part.map((r) => r.id)] : part.map((r) => r.id)),
    );
  if (input.ran.defects && p3.length) table('P3 – Minor issues', 'P3', p3, C.P3, false);
  if (input.ran.defects && !p1.length) at.set('P1', at.get('P2') || at.get('P3') || at.get('summary')!);
  if (input.ran.defects && !p2.length) at.set('P2', at.get('P3') || at.get('P1')!);
  if (input.ran.defects && !p3.length) at.set('P3', at.get('P2') || at.get('P1')!);
  if (input.ran.suggestions) {
    if (sugg.length) {
      divider('sugg', 'Suggestions', sugg.length, 'Ideas to make the website more engaging and increase conversions.', '7C3AED');
      table('Suggestions to engage users', 'sugg', sugg, '7C3AED', true);
    }
    else add('table', (s) => { header(s, 'Suggestions'); s.addText('No suggestions were found by the automated checks.', { x: 0.6, y: 1.4, w: 11, h: 0.6, fontFace: FONT, fontSize: 16 }); }, ['sugg']);
  }

  // Page speed
  if (speedPages.length) {
    divider('speed', 'Page speed', speedPages.length, 'Google PageSpeed Insights (Lighthouse) results for Mobile and Desktop.', '0284C7');
    add('speed', (s) => {
      header(s, 'Page speed – performance scores', '0EA5E9');
      s.addChart(
        'bar',
        [
          { name: 'Mobile', labels: speedPages.map((p) => p.name.slice(0, 18)), values: speedPages.map((p) => p.mobile?.score ?? 0) },
          { name: 'Desktop', labels: speedPages.map((p) => p.name.slice(0, 18)), values: speedPages.map((p) => p.desktop?.score ?? 0) },
        ],
        { x: 0.5, y: 1.1, w: 12.3, h: 5.6, barDir: 'col', barGrouping: 'clustered', chartColors: ['0EA5E9', '6366F1'], showValue: true, showLegend: true, legendPos: 'b', valAxisMaxVal: 100, valAxisMinVal: 0, catAxisLabelFontSize: 10, showTitle: true, title: 'Score out of 100 (90+ Good, 50–89 Needs Improvement, below 50 Poor)', titleFontSize: 13 },
      );
    }, ['speed']);
    chunk(speedPages, 2).forEach((part) =>
      add('speedTable', (s) => {
        header(s, 'Page speed – Core Web Vitals', '0EA5E9');
        part.forEach((p, k) => {
          const y = 1.05 + k * 2.95;
          s.addText([{ text: `${p.name}   `, options: { bold: true, fontSize: 13, color: C.ink } }, link(p.url, { url: p.url }, 11), { text: `   Mobile ${p.mobile?.score ?? '–'} · Desktop ${p.desktop?.score ?? '–'}`, options: { fontSize: 12, bold: true, color: C.brand } }], { x: 0.4, y, w: W - 0.8, h: 0.35, fontFace: FONT });
          const metrics = (p.mobile || p.desktop)!.metrics;
          const st = (m?: { observed: string; status: string }) => (m ? { text: `${m.observed} (${m.status === 'pass' ? 'Pass' : m.status === 'warning' ? 'Warning' : m.status === 'fail' ? 'Fail' : 'N/A'})`, options: { color: m.status === 'pass' ? '15803D' : m.status === 'warning' ? 'B45309' : m.status === 'fail' ? 'DC2626' : C.muted } } : { text: '–' });
          const rows = metrics.map((m, i) => [{ text: `${m.label} (${m.short})` }, st(p.mobile?.metrics[i]), st(p.desktop?.metrics[i])]);
          s.addTable([[{ text: 'Metric', options: { bold: true, color: 'FFFFFF', fill: { color: '0D904F' } } }, { text: 'Mobile', options: { bold: true, color: 'FFFFFF', fill: { color: '0D904F' } } }, { text: 'Desktop', options: { bold: true, color: 'FFFFFF', fill: { color: '0D904F' } } }], ...rows] as never, { x: 0.4, y: y + 0.4, w: 7.4, colW: [3.4, 2, 2], fontFace: FONT, fontSize: 10, border: { type: 'solid', color: C.line, pt: 0.75 }, rowH: 0.3 });
          const tips = [...(p.mobile?.audits || [])].sort((a, b) => b.savingsMs - a.savingsMs).slice(0, 4);
          s.addText([{ text: 'Top improvements', options: { bold: true, fontSize: 12, color: C.ink, breakLine: true } }, ...(tips.length ? tips.map((a) => ({ text: a.title, options: { bullet: true, fontSize: 11, color: C.ink, breakLine: true } })) : [{ text: 'No major opportunities reported.', options: { fontSize: 11, color: C.muted } }])], { x: 8.1, y: y + 0.4, w: 4.8, h: 2.3, fontFace: FONT, valign: 'top' });
        });
      }),
    );
  }

  // Next steps
  add('next', (s) => {
    header(s, 'Next steps');
    const steps = [
      p1.length && `Fix the ${p1.length} P1 critical issue(s) first – they block users or hurt trust and sales.`,
      p2.length && `Then fix the ${p2.length} P2 important issue(s) – usability, accessibility and mobile experience.`,
      p3.length && `Plan the ${p3.length} P3 minor issue(s) in the next maintenance cycle.`,
      input.ran.suggestions && sugg.length && `Review the ${sugg.length} suggestion(s) to improve engagement and conversions.`,
      speedPages.length && 'Work on the page speed improvements, starting with pages scoring below 50 on Mobile.',
      'Re-run the audit after the fixes to confirm everything is resolved.',
    ].filter(Boolean) as string[];
    const colors = ['DC2626', 'D97706', '16A34A', '7C3AED', '0284C7', '4F46E5'];
    const gap = Math.min(0.95, 5.6 / steps.length);
    steps.forEach((t, i) => {
      const y = 1.25 + i * gap;
      const col = colors[i % colors.length];
      s.addShape('roundRect', { x: 0.6, y, w: 12.1, h: gap - 0.15, fill: { color: 'F8FAFC' }, line: { color: C.line, width: 1 }, rectRadius: 0.1 });
      s.addShape('ellipse', { x: 0.8, y: y + (gap - 0.15 - 0.55) / 2, w: 0.55, h: 0.55, fill: { color: col } });
      s.addText(String(i + 1), { x: 0.8, y: y + (gap - 0.15 - 0.55) / 2, w: 0.55, h: 0.55, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 16, bold: true, color: 'FFFFFF' });
      s.addText(t, { x: 1.6, y, w: 10.9, h: gap - 0.15, valign: 'middle', fontFace: FONT, fontSize: 16, color: C.ink });
    });
  }, ['next']);

  // Full-size screenshot slides (appendix), each with a Back link
  const issueRows = input.rows.filter((r) => (r.kind === 'defect' ? input.ran.defects : input.ran.suggestions));
  for (const r of issueRows)
    for (const sh of r.shots)
      add('shot', (s) => {
        header(s, `${r.id} – ${AUDIT_DEVICES[sh.device].label} screenshot`, C[r.priority as 'P1']);
        const d = AUDIT_DEVICES[sh.device];
        const maxW = 11.5, maxH = 5.6;
        const scale = Math.min(maxW / d.width, maxH / d.height);
        const w = d.width * scale, h = d.height * scale;
        s.addImage({ data: `data:image/jpeg;base64,${sh.data}`, x: (W - w) / 2, y: 1.05, w, h });
        s.addText([link(`← Back to ${r.id}`, { slide: at.get(r.id)! }, 14), { text: '     ', options: {} }, ...pageLinks(r, 11)], { x: 0.5, y: 6.7, w: W - 1, h: 0.35, fontFace: FONT });
      }, [`shot:${r.id}:${sh.device}`]);

  // ---- 2. Render.
  plan.forEach((p, i) => {
    slideNo = i + 1;
    p.build(pptx.addSlide());
  });
  return (await pptx.write({ outputType: 'blob' })) as Blob;
}
