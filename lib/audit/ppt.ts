import type { PageResult } from '@/lib/types';
import { impactOf } from './impact';
import { deviceText } from './report';
import { AUDIT_DEVICES, type AuditDevice, type AuditRow } from './types';

const C = { ink: '1E293B', muted: '64748B', line: 'E2E8F0', brand: '0B3C61', soft: 'E8F2FA', link: '1155CC', P1: 'EF4444', P2: 'F59E0B', P3: '22C55E' };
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
  /** Include the accessibility (WCAG) section. */
  a11y?: boolean;
  /** Company logo as a data URL (PNG/JPG). */
  logo?: string;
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
  // ---- Arista brand theme (navy, sky blue, orange accent)
  const B = { navy: '0B3C61', mid: '24557A', sky: '3B9AD0', orange: 'F5A623', pale: 'CFE8F7' };
  const TAG = 'Delivering Best Results Every Day';
  const LOGO_RATIO = 0.862; // width / height of public/brand/arista-logo.png
  /** Company logo: the real image when provided, otherwise an "Arista" badge. */
  const logo = (s: Slide, x: number, y: number, size: number, circle = true) => {
    if (circle) s.addShape('ellipse', { x, y, w: size, h: size, fill: { color: 'FFFFFF' }, line: { color: B.sky, width: Math.max(1, size * 2.5) } });
    const pad = circle ? size * 0.18 : 0;
    const ih = size - pad * 2, iw = ih * LOGO_RATIO;
    if (input.logo) s.addImage({ data: input.logo, x: x + (size - iw) / 2, y: y + pad, w: iw, h: ih });
    else s.addText([{ text: 'Arista', options: { fontSize: Math.round(size * 13), bold: true, color: B.navy, breakLine: true } }, { text: 'Systems Pvt. Ltd.', options: { fontSize: Math.max(5, Math.round(size * 4.5)), color: '475569' } }], { x, y, w: size, h: size, align: 'center', valign: 'middle', fontFace: FONT });
  };
  const arcs = (s: Slide, cx: number, cy: number, radii: number[]) => {
    for (const r of radii) s.addShape('ellipse', { x: cx - r, y: cy - r, w: r * 2, h: r * 2, fill: { color: B.navy, transparency: 100 }, line: { color: '3E6A8F', width: 1 } });
  };
  const header = (s: Slide, title: string, color = B.sky) => {
    s.background = { color: 'FFFFFF' };
    s.addShape('rect', { x: 0, y: 0, w: W, h: 0.12, fill: { color: B.navy } });
    s.addShape('rect', { x: 0.45, y: 0.32, w: 0.09, h: 0.6, fill: { color } });
    s.addText(title, { x: 0.65, y: 0.27, w: W - 2.6, h: 0.7, fontFace: FONT, fontSize: 26, bold: true, color: B.navy });
    s.addShape('line', { x: 0.45, y: 6.88, w: W - 0.9, h: 0, line: { color: C.line, width: 0.75 } });
    logo(s, 0.45, 6.95, 0.42, false);
    s.addText(`Arista Systems Pvt. Ltd.  |  ${TAG}  |  Website Health Report · ${host}`, { x: 1.0, y: 6.97, w: 9, h: 0.35, fontFace: FONT, fontSize: 9, color: B.navy });
    s.addShape('ellipse', { x: W - 0.95, y: 6.93, w: 0.45, h: 0.45, fill: { color: B.navy } });
    s.addText(String(slideNo), { x: W - 0.95, y: 6.93, w: 0.45, h: 0.45, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 10, bold: true, color: 'FFFFFF' });
  };
  let slideNo = 0;
  let secNo = 0;
  // Section divider in the Arista style: navy, SECTION 0X, big title, arcs and orange dot.
  const divider = (id: string, title: string, count: number | string, note: string, color: string) => {
    const n = String(++secNo).padStart(2, '0');
    add('divider', (s) => {
      s.background = { color: B.navy };
      logo(s, 0.6, 0.45, 0.85);
      s.addText(`SECTION ${n}`, { x: 0.9, y: 2.0, w: 6, h: 0.4, fontFace: FONT, fontSize: 13, bold: true, color: B.sky, charSpacing: 5 });
      s.addText(title, { x: 0.9, y: 2.45, w: 9.5, h: 1.2, fontFace: FONT, fontSize: 44, bold: true, color: 'FFFFFF' });
      s.addText(note, { x: 0.9, y: 3.85, w: 8.5, h: 0.8, fontFace: FONT, fontSize: 18, color: B.pale });
      s.addShape('roundRect', { x: 0.9, y: 4.9, w: 2.3, h: 0.6, fill: { color }, rectRadius: 0.3 });
      s.addText(`${count} item(s)`, { x: 0.9, y: 4.9, w: 2.3, h: 0.6, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 16, bold: true, color: 'FFFFFF' });
    }, [id]);
  };
  const link = (text: string, target: { url?: string; slide?: number }, size = 11) => ({ text, options: { hyperlink: target.url ? { url: target.url } : { slide: target.slide! }, color: C.link, underline: { style: 'sng' as const }, fontSize: size } });
  const pageLinks = (r: AuditRow, size = 11) =>
    r.pageUrl.split('\n').flatMap((u, i, a) => [link(u, { url: u }, size), ...(i < a.length - 1 ? [{ text: '\n', options: { fontSize: size } }] : [])]);
  const shotLinks = (r: AuditRow, size = 11) =>
    r.shots.flatMap((sh, i) => [link(`${AUDIT_DEVICES[sh.device].label} – View screenshot`, { slide: at.get(`shot:${r.id}:${sh.device}`)! }, size), ...(i < r.shots.length - 1 ? [{ text: '   ', options: { fontSize: size } }] : [])]);

  // Title (Arista corporate cover)
  add('title', (s) => {
    s.background = { color: B.navy };
    arcs(s, 9.75, 3.75, [3.3]);
    s.addShape('ellipse', { x: 7.45, y: 1.45, w: 4.6, h: 4.6, fill: { color: B.mid } });
    logo(s, 8.15, 2.15, 3.2);
    s.addShape('ellipse', { x: 11.75, y: 1.05, w: 0.32, h: 0.32, fill: { color: B.sky } });
    s.addShape('ellipse', { x: 6.9, y: 5.65, w: 0.5, h: 0.5, fill: { color: B.orange } });
    s.addText('ARISTA SYSTEMS PVT. LTD.', { x: 0.8, y: 1.45, w: 6.5, h: 0.4, fontFace: FONT, fontSize: 13, bold: true, color: B.sky, charSpacing: 5 });
    s.addText('Website Health Report', { x: 0.8, y: 1.9, w: 6.6, h: 1.5, fontFace: FONT, fontSize: 40, bold: true, color: 'FFFFFF', valign: 'top' });
    s.addText(host, { x: 0.8, y: 3.45, w: 6.6, h: 0.6, fontFace: FONT, fontSize: 22, color: B.pale });
    s.addText([link(input.site, { url: input.site }, 12)], { x: 0.8, y: 4.05, w: 6.6, h: 0.35, fontFace: FONT });
    s.addText(
      [
        { text: `Devices: ${input.devices.map((d) => AUDIT_DEVICES[d].label).join(', ')}  |  ${input.pages.length} page(s)`, options: { breakLine: true } },
        { text: input.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) },
      ],
      { x: 0.8, y: 4.65, w: 6.6, h: 0.8, fontFace: FONT, fontSize: 13, color: 'FFFFFF', valign: 'top', paraSpaceAfter: 6 },
    );
    s.addText(TAG, { x: 0.8, y: 6.35, w: 6, h: 0.35, fontFace: FONT, fontSize: 12, italic: true, color: B.sky });
  });

  // Contents (Arista agenda layout; filled after planning)
  const a11yRows = input.a11y ? input.rows.filter((r) => r.kind === 'a11y') : [];
  const sections: [string, string][] = [['summary', 'Executive summary'], ['scope', 'What we audited']];
  if (input.ran.defects) sections.push(['P1', `P1 – Critical issues (${p1.length})`], ['P2', `P2 – Important issues (${p2.length})`], ['P3', `P3 – Minor issues (${p3.length})`]);
  if (input.ran.suggestions) sections.push(['sugg', `Suggestions (${sugg.length})`]);
  if (input.a11y) sections.push(['a11y', `Accessibility – WCAG A & AA (${a11yRows.length})`]);
  if (speedPages.length) sections.push(['speed', 'Page speed results']);
  sections.push(['next', 'Next steps']);
  add('toc', (s) => {
    s.background = { color: 'FFFFFF' };
    s.addShape('rect', { x: 0, y: 0, w: 4.4, h: 7.5, fill: { color: B.navy } });
    arcs(s, 3.25, 6.35, [0.95, 0.65]);
    s.addShape('ellipse', { x: 2.9, y: 6.0, w: 0.7, h: 0.7, fill: { color: B.mid } });
    s.addText('Contents', { x: 0.65, y: 0.9, w: 3.5, h: 0.9, fontFace: FONT, fontSize: 36, bold: true, color: 'FFFFFF' });
    s.addText([{ text: 'Website Health Report', options: { breakLine: true } }, { text: host, options: { breakLine: true } }, { text: input.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) }], { x: 0.65, y: 2.3, w: 3.5, h: 1.2, fontFace: FONT, fontSize: 14, color: B.pale, valign: 'top' });
    logo(s, 0.65, 6.0, 0.95);
    s.addText(
      sections.map(([id, label], i) => ({ ...link(`${i + 1}.  ${label}`, { slide: at.get(id) || 1 }, 20), options: { ...link('', { slide: at.get(id) || 1 }, 20).options, breakLine: true } })),
      { x: 5.0, y: 1.0, w: 7.8, h: 5.4, fontFace: FONT, valign: 'middle', paraSpaceAfter: 12 },
    );
    s.addText(`Arista Systems Pvt. Ltd.  |  ${TAG}`, { x: 5.0, y: 6.95, w: 6, h: 0.35, fontFace: FONT, fontSize: 9, color: B.navy });
    s.addShape('ellipse', { x: W - 0.95, y: 6.9, w: 0.45, h: 0.45, fill: { color: B.navy } });
    s.addText(String(slideNo), { x: W - 0.95, y: 6.9, w: 0.45, h: 0.45, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 10, bold: true, color: 'FFFFFF' });
  });

  // Accessibility section (optional): divider, introduction, then 2 issue cards per slide.
  const a11ySection = () => {
    divider('a11y', 'Accessibility', a11yRows.length, 'Checked against WCAG 2.0, 2.1 and 2.2 – Level A and AA', B.sky);
    add('a11yIntro', (s) => {
      header(s, 'About the accessibility check');
      const lvl = (l: string) => a11yRows.filter((r) => r.a11y?.level === l).length;
      s.addText(
        [
          { text: 'What is WCAG?', options: { bold: true, color: B.navy, fontSize: 15, breakLine: true } },
          { text: 'The Web Content Accessibility Guidelines are the international standard for making websites usable by everyone, including people with visual, hearing, motor or cognitive disabilities.', options: { fontSize: 13, breakLine: true } },
          { text: ' ', options: { fontSize: 6, breakLine: true } },
          { text: 'Level A – essential', options: { bold: true, color: B.navy, fontSize: 14, breakLine: true } },
          { text: 'The minimum requirements; without them some users cannot use the site at all.', options: { fontSize: 13, breakLine: true } },
          { text: 'Level AA – recommended standard', options: { bold: true, color: B.navy, fontSize: 14, breakLine: true } },
          { text: 'The level most laws and policies require (e.g. ADA, European Accessibility Act).', options: { fontSize: 13, breakLine: true } },
          { text: ' ', options: { fontSize: 6, breakLine: true } },
          { text: 'Why it matters', options: { bold: true, color: B.navy, fontSize: 14, breakLine: true } },
          { text: 'More customers can use the site, lower legal risk, and better SEO and usability for everyone.', options: { fontSize: 13, breakLine: true } },
          { text: 'How we tested: automated WCAG rules (axe-core) on every audited page and device.', options: { fontSize: 11, italic: true, color: C.muted } },
        ],
        { x: 0.6, y: 1.2, w: 6.4, h: 5.5, fontFace: FONT, color: C.ink, valign: 'top' },
      );
      const cards: [string, number, string][] = [['Total issues', a11yRows.length, B.navy], ['Level A', lvl('A'), B.sky], ['Level AA', lvl('AA'), B.orange]];
      cards.forEach(([label, n, col], i) => {
        const x = 7.4 + i * 1.85;
        s.addShape('roundRect', { x, y: 1.25, w: 1.7, h: 1.45, fill: { color: 'F8FAFC' }, line: { color: col, width: 1.5 }, rectRadius: 0.1 });
        s.addText(String(n), { x, y: 1.35, w: 1.7, h: 0.8, align: 'center', fontFace: FONT, fontSize: 32, bold: true, color: col });
        s.addText(label, { x, y: 2.15, w: 1.7, h: 0.4, align: 'center', fontFace: FONT, fontSize: 11, bold: true, color: C.ink });
      });
      if (a11yRows.length) {
        const pr = (p: string) => a11yRows.filter((r) => r.priority === p).length;
        s.addChart('doughnut', [{ name: 'Priority', labels: ['P1 Critical', 'P2 Important', 'P3 Minor'], values: [pr('P1'), pr('P2'), pr('P3')] }], {
          x: 7.4, y: 2.9, w: 5.4, h: 3.8, holeSize: 55, chartColors: [C.P1, C.P2, C.P3], showPercent: true, showLegend: true, legendPos: 'r', legendFontSize: 11, dataLabelColor: 'FFFFFF', showTitle: true, title: 'Accessibility issues by priority', titleFontSize: 13, titleColor: B.navy,
        });
      }
    });
    chunk(a11yRows, 2).forEach((part) =>
      add('a11yCards', (s) => {
        header(s, 'Accessibility issues (WCAG)', B.sky);
        part.forEach((r, k) => {
          const y = 1.2 + k * 2.8;
          const col = C[r.priority as 'P1'];
          s.addShape('roundRect', { x: 0.45, y, w: W - 0.9, h: 2.6, fill: { color: 'F8FAFC' }, line: { color: C.line, width: 1 }, rectRadius: 0.1 });
          s.addShape('rect', { x: 0.45, y, w: 0.1, h: 2.6, fill: { color: col } });
          s.addText(`${r.id}  ·  ${r.module}`, { x: 0.75, y: y + 0.12, w: 8.6, h: 0.45, fontFace: FONT, fontSize: 15, bold: true, color: B.navy });
          const badge = (t: string, x: number, w: number, c: string) => {
            s.addShape('roundRect', { x, y: y + 0.15, w, h: 0.38, fill: { color: c }, rectRadius: 0.19 });
            s.addText(t, { x, y: y + 0.15, w, h: 0.38, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 10, bold: true, color: 'FFFFFF' });
          };
          badge(`WCAG ${r.a11y?.criterion ?? ''}`.slice(0, 22), 9.5, 1.75, B.navy);
          badge(`Level ${r.a11y?.level ?? ''}`, 11.32, 0.85, B.sky);
          badge(r.priority, 12.22, 0.55, col);
          const cut = (t = '', n = 230) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
          s.addText(
            [
              { text: 'What we found  ', options: { bold: true, color: 'DC2626', fontSize: 11 } },
              { text: cut(r.a11y?.current), options: { fontSize: 11, breakLine: true } },
              { text: 'WCAG requires  ', options: { bold: true, color: B.navy, fontSize: 11 } },
              { text: cut(r.a11y?.standard, 180), options: { fontSize: 11, breakLine: true } },
              { text: 'How to improve  ', options: { bold: true, color: '16A34A', fontSize: 11 } },
              { text: cut(r.a11y?.fix?.split(' Guidance:')[0], 180), options: { fontSize: 11 } },
            ],
            { x: 0.75, y: y + 0.6, w: W - 1.4, h: 1.45, fontFace: FONT, color: C.ink, valign: 'top', paraSpaceAfter: 3 },
          );
          s.addText([{ text: `${deviceText(r)}  ·  `, options: { fontSize: 10, color: C.muted } }, ...pageLinks(r, 10).slice(0, 1), ...(r.shots.length ? [{ text: '   ', options: { fontSize: 10 } }, ...shotLinks(r, 10)] : [])], { x: 0.75, y: y + 2.08, w: W - 1.4, h: 0.4, fontFace: FONT });
        });
      }, part.map((r) => r.id)),
    );
  };

  // Executive summary with priority pie
  add('summary', (s) => {
    header(s, 'Executive summary');
    const total = defects.length;
    const [health, hColor] = p1.length ? ['Needs urgent attention', C.P1] : p2.length ? ['Needs improvement', C.P2] : ['Good', C.P3];
    const cards: [string, number, string, string][] = [
      ['Total issues', total, '0B3C61', 'E8F2FA'],
      ['P1 Critical', p1.length, 'DC2626', 'FEF2F2'],
      ['P2 Important', p2.length, 'D97706', 'FFFBEB'],
      ['P3 Minor', p3.length, '16A34A', 'F0FDF4'],
      ...(input.ran.suggestions ? ([['Suggestions', sugg.length, '3B9AD0', 'EAF5FC']] as [string, number, string, string][]) : []),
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

  if (input.a11y) a11ySection();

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
      input.a11y && a11yRows.length && `Fix the ${a11yRows.length} accessibility issue(s) to meet WCAG Level A and AA.`,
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
  const issueRows = input.rows.filter((r) => (r.kind === 'defect' ? input.ran.defects : r.kind === 'a11y' ? !!input.a11y : input.ran.suggestions));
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
