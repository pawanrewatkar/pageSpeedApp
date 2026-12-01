import { NextResponse } from 'next/server';
import { assertPublicHost } from '@/lib/discover';
import { normalizeUrl } from '@/lib/urls';
import { runAudit } from '@/lib/audit/run';
import { AUDIT_DEVICES, type AuditDevice, type AuditRequest } from '@/lib/audit/types';

export const maxDuration = 60;

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');

export async function POST(request: Request) {
  const b = await request.json().catch(() => ({}));
  const url = normalizeUrl(b?.url);
  if (!url) return NextResponse.json({ error: 'Enter a valid public page URL.' }, { status: 400 });
  if (!(b?.device in AUDIT_DEVICES)) return NextResponse.json({ error: 'Unknown device.' }, { status: 400 });
  try {
    await assertPublicHost(new URL(url).hostname);
  } catch {
    return NextResponse.json({ error: 'This address cannot be audited (not a public website).' }, { status: 400 });
  }
  const req: AuditRequest = {
    url,
    pageName: str(b.pageName, 80) || 'Page',
    isHome: !!b.isHome,
    device: b.device as AuditDevice,
    phase: b.phase === 'forms' ? 'forms' : 'page',
    options: { ui: !!b.options?.ui, functional: !!b.options?.functional, suggestions: !!b.options?.suggestions },
    form: { name: str(b.form?.name, 80), email: str(b.form?.email, 120), phone: str(b.form?.phone, 30), message: str(b.form?.message, 500) },
    checkLinks: !!b.checkLinks,
  };
  try {
    return NextResponse.json(await runAudit(req));
  } catch (e) {
    console.error('[audit]', e);
    const msg = (e as Error).message || '';
    return NextResponse.json({ error: /Chrome|Edge|CHROME_PATH/.test(msg) ? msg : 'The audit could not run for this page. Please try again.' }, { status: 500 });
  }
}
