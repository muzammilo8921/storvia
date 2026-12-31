import {NextResponse} from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import {hashPassword,verifyPassword} from '@/lib/password';
import {prisma} from '@/lib/prisma';
import {requireOwner, logActivity} from '@/lib/auth';
import {sharedRateLimited} from '@/lib/auth-guard';
import {sendMail, mailErrorCode, mailErrorDetail} from '@/lib/mailer';
import {getPlatformSettings, savePlatformSettings, PLATFORM_OWNER_EMAIL} from '@/lib/owner-settings';
import {platformMailStatus, savePlatformMailConfig, clearPlatformMailConfig} from '@/lib/platform-mail';
import {platformIntegrationsStatus, savePlatformIntegration, clearPlatformIntegration, testPlatformIntegration} from '@/lib/platform-integrations';
import {whatsappGatewayStatus, saveWhatsAppGateway, clearWhatsAppGateway, testWhatsAppGateway} from '@/lib/whatsapp-gateway';
import {ownerProviderStatuses} from '@/lib/billing-server';
import {isOwnerEmail} from '@/lib/owner-role';
import {makePlatformOwner, removePlatformOwner} from '@/lib/owner-admin';
import {jsonRoute,safeErrorMessage} from '@/lib/api-error';

export const dynamic = 'force-dynamic';

/** Owner-only platform settings. Secrets are never returned — only masked
 *  status (configured/source/user), never passwords or keys. */
async function ownersList() {
  const rows = await prisma.user.findMany({
    where: {role: 'OWNER'} as any,
    select: {id: true, name: true, email: true, status: true, emailVerifiedAt: true, createdAt: true} as any,
    orderBy: {createdAt: 'asc'},
  }).catch(() => [] as any[]);
  return (rows as any[]).map(u => ({
    id: u.id, name: u.name || '', email: u.email, status: u.status,
    verified: !!u.emailVerifiedAt, primary: isOwnerEmail(u.email),
  }));
}

async function GETHandler() {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({error: 'Owner only.'}, {status: 403});
  const [settings, mail, providers, owners, integrations, whatsapp] = await Promise.all([
    getPlatformSettings(), platformMailStatus(),
    ownerProviderStatuses().catch(() => []), ownersList(),
    platformIntegrationsStatus().catch(() => null),
    whatsappGatewayStatus().catch(() => null),
  ]);
  return NextResponse.json({
    ok: true, settings, mail, providers, owners, integrations, whatsapp,
    ownerEmail: PLATFORM_OWNER_EMAIL || owner.email,
    smtpConfigured: mail.configured, smtp: mail,
  });
}

async function reauth(owner: any, password: unknown) {
  if (await sharedRateLimited(null, 'owner-settings-reauth', owner.id, 20, 3600_000))
    return 'Too many attempts. Try again later.';
  const ok = await verifyPassword(String(password || ''), owner.passwordHash || '');
  if (ok) { const { assertOwnerFresh } = await import('@/lib/owner-admin');
    const stale = await assertOwnerFresh(owner);
    if (stale && !stale.ok) return stale.error; }
  return ok ? '' : 'Enter your password to continue.';
}

/** Actions: settings save (default), testEmail, mail.save, mail.clear,
 *  owner.add, owner.remove. Sensitive actions need owner password reauth. */
async function POSTHandler(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({error: 'Owner only.'}, {status: 403});
  const body = await readJsonCapped(req,2097152);
  try {
    if (body?.action === 'testEmail') {
      // Owner-only (requireOwner: OWNER role + verified + active) and the
      // recipient is ALWAYS the signed-in owner's own address — any
      // client-supplied recipient is ignored, so this can never be used
      // to mail arbitrary addresses. Added owners are not broken: the
      // test goes to whichever owner is signed in, not only OWNER_EMAIL.
      const err = await reauth(owner, body.password);
      if (err) return NextResponse.json({error: err}, {status: 401});
      if (await sharedRateLimited(null, 'owner-test-email', owner.id, 5, 3600_000))
        return NextResponse.json({error: 'Too many test emails. Try again later.'}, {status: 429});
      const to = owner.email.toLowerCase().trim();
      try {
        const r: any = await sendMail(to, 'Storvia test email',
          '<p>Storvia email is working. OTP codes will arrive like this.</p>',
          'Storvia email is working.');
        await logActivity(owner.email, 'testEmail', 'self ok');
        return NextResponse.json({ok: true, sent: !!r.sent, via: r.via || 'smtp', to,
          mail: await platformMailStatus(), smtp: await platformMailStatus()});
      } catch (e: any) {
        await logActivity(owner.email, 'testEmail', 'self failed');
        return NextResponse.json({ok: false, error: 'Test email could not be sent.',
          mailError: mailErrorCode(e), mailDetail: mailErrorDetail(e),
          mail: await platformMailStatus(), smtp: await platformMailStatus()}, {status: 502});
      }
    }
    if (body?.action === 'mail.save' || body?.action === 'mail.clear') {
      const err = await reauth(owner, body.password);
      if (err) return NextResponse.json({error: err}, {status: 401});
      const mail = body.action === 'mail.save'
        ? await savePlatformMailConfig(body.mail || {})
        : await clearPlatformMailConfig();
      await logActivity(owner.email, body.action,
        body.action === 'mail.save' ? `${mail.provider} ${mail.user || mail.fromEmail || ''}` : 'cleared');
      return NextResponse.json({ok: true, mail,
        message: body.action === 'mail.save' ? 'Email saved. OTP codes will use it now.' : 'Panel email removed. Server env email, if set, will now be used for OTP.'});
    }
    if (body?.action === 'owner.add') {
      if (!isOwnerEmail(owner.email))
        return NextResponse.json({error: 'Only the primary owner can add owners.'}, {status: 403});
      const err = await reauth(owner, body.password);
      if (err) return NextResponse.json({error: err}, {status: 401});
      const email = String(body.email || '').toLowerCase().trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
        return NextResponse.json({error: 'Enter a valid email.'}, {status: 400});
      const target: any = await prisma.user.findUnique({where: {email}, select: {id: true}});
      if (!target)
        return NextResponse.json({error: 'No account with that email. Ask them to sign up first, then add them here.'}, {status: 404});
      // Cap + verified/active conditional write + token bump, shared
      // with user.makeOwner (lib/owner-admin.ts).
      const r = await makePlatformOwner(owner, target.id);
      if (!r.ok) return NextResponse.json({error: r.error}, {status: r.status});
      await logActivity(owner.email, 'owner.add', email);
      return NextResponse.json({ok: true, owners: await ownersList(), message: `${email} is now an owner.`});
    }
    if (body?.action === 'owner.remove') {
      if (!isOwnerEmail(owner.email))
        return NextResponse.json({error: 'Only the primary owner can remove owners.'}, {status: 403});
      const err = await reauth(owner, body.password);
      if (err) return NextResponse.json({error: err}, {status: 401});
      const id = String(body.id || '');
      const r = await removePlatformOwner(owner, id);
      if (!r.ok) return NextResponse.json({error: r.error}, {status: r.status});
      await logActivity(owner.email, 'owner.remove', r.email);
      return NextResponse.json({ok: true, owners: await ownersList(),
        message: `${r.email} is no longer an owner.`});
    }
    if (body?.action === 'integration.save' || body?.action === 'integration.clear' || body?.action === 'integration.test') {
      const group = String(body.group || '');
      if (body.action === 'integration.test') {
        const err = await reauth(owner, body.password);
        if (err) return NextResponse.json({error: err}, {status: 401});
        if (await sharedRateLimited(null, 'owner-integration-test', owner.id, 20, 3600_000))
          return NextResponse.json({error: 'Too many tests. Try again later.'}, {status: 429});
        const t = await testPlatformIntegration(group);
        await logActivity(owner.email, 'integration.test', group + (t.ok ? ' ok' : ' failed'));
        return NextResponse.json({ok: t.ok, message: t.message,
          integrations: await platformIntegrationsStatus()}, {status: t.ok ? 200 : 502});
      }
      const err = await reauth(owner, body.password);
      if (err) return NextResponse.json({error: err}, {status: 401});
      const integrations = body.action === 'integration.save'
        ? await savePlatformIntegration(group, body.values || {})
        : await clearPlatformIntegration(group);
      await logActivity(owner.email, body.action, group);
      return NextResponse.json({ok: true, integrations,
        message: body.action === 'integration.save' ? 'Saved in panel.' : 'Panel copy removed. If a server env value exists, that one will now be used.'});
    }
    // dec31-next113: WhatsApp OTP gateway — Owner Settings panel only,
    // encrypted + masked, owner password reauth for every action.
    if (body?.action === 'whatsapp.save' || body?.action === 'whatsapp.clear' || body?.action === 'whatsapp.test') {
      const err = await reauth(owner, body.password);
      if (err) return NextResponse.json({error: err}, {status: 401});
      if (body.action === 'whatsapp.test') {
        if (await sharedRateLimited(null, 'owner-whatsapp-test', owner.id, 5, 3600_000))
          return NextResponse.json({error: 'Bohat test ho gaye. Thodi dair baad try karein.'}, {status: 429});
        const t = await testWhatsAppGateway(body.phone, body.country);
        await logActivity(owner.email, 'whatsapp.test', t.ok ? 'ok' : 'failed');
        return NextResponse.json({ok: t.ok, message: t.message, whatsapp: t.status},
          {status: t.ok ? 200 : 502});
      }
      const whatsapp = body.action === 'whatsapp.save'
        ? await saveWhatsAppGateway(body.values || {})
        : await clearWhatsAppGateway();
      await logActivity(owner.email, body.action,
        body.action === 'whatsapp.save' ? whatsapp.provider : 'disconnected');
      return NextResponse.json({ok: true, whatsapp,
        message: body.action === 'whatsapp.save'
          ? 'WhatsApp gateway connect ho gaya. Ab test message bhej kar check karein.'
          : 'WhatsApp gateway disconnect ho gaya. Ab codes sirf email par jayenge.'});
    }
    const result = await savePlatformSettings(body?.settings ?? body);
    if (!result.ok) return NextResponse.json({error: result.error}, {status: 400});
    await logActivity(owner.email, 'setting.save.batch', result.changed.join(','));
    return NextResponse.json({ok: true, settings: result.settings, changed: result.changed});
  } catch (e: any) {
    return NextResponse.json({error: safeErrorMessage(e, 'Could not save.')}, {status: 400});
  }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
