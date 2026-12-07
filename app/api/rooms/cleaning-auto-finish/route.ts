import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { assertSameOrigin } from '@/lib/auth/csrf';
import { requireHospitalAccess } from '@/lib/hospital/access';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { finishOverdueCleaning, type CleaningAutoFinishResult } from '@/lib/cleaning-auto-finish-server';

export const runtime = 'nodejs';
export const maxDuration = 60;
const headers = { 'Cache-Control': 'no-store' };

function respond(result: CleaningAutoFinishResult, scope: 'all' | 'hospital') {
  const body = {
    checkedRooms: result.checkedRooms,
    finished: result.finished.map(({ roomId, fromIndex, toIndex, stateRevision, hospitalId }) => (
      scope === 'all' ? { hospitalId, roomId, fromIndex, toIndex } : { roomId, fromIndex, toIndex, stateRevision }
    )),
    failed: result.failedRoomIds.length,
  };
  // Neúspěšný sál se zopakuje při dalším spuštění; plánovač vidí chybu v odpovědi.
  return NextResponse.json(body, { status: result.failedRoomIds.length > 0 ? 503 : 200, headers });
}

/**
 * Plánovač v databázi (pg_cron + pg_net, scripts/25-cleaning-auto-finish-scheduler.sql)
 * volá každou minutu. Používá stejné serverové tajemství jako plánovač
 * iOS oznámení. Prohlížeč nemůže zvolit sál, fázi ani čas.
 */
export async function GET(request: NextRequest) {
  const expected = process.env.PUSH_DISPATCH_SECRET;
  const actual = request.headers.get('authorization')?.replace(/^Bearer /, '') || '';
  if (!expected || expected.length < 32 || Buffer.byteLength(actual) !== Buffer.byteLength(expected)
    || !timingSafeEqual(Buffer.from(expected), Buffer.from(actual))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers });
  }
  try {
    return respond(await finishOverdueCleaning(getSupabaseAdmin()), 'all');
  } catch {
    return NextResponse.json({ error: 'Automatické ukončení úklidu selhalo.' }, { status: 503, headers });
  }
}

/**
 * Pobídka z otevřené aplikace, když u některého sálu vidí úklid po limitu.
 * Server rozhodne sám podle svého času a čerstvého stavu, a jen v nemocnici
 * přihlášeného uživatele.
 */
export async function POST(request: NextRequest) {
  const access = await requireHospitalAccess(request);
  if (access instanceof NextResponse) return access;
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Neplatný požadavek.' }, { status: 400, headers });
  }
  try {
    if (!body || typeof body !== 'object' || Array.isArray(body)
      || Object.keys(body).some(key => key !== 'hospitalId')
      || typeof (body as { hospitalId?: unknown }).hospitalId !== 'string') {
      return NextResponse.json({ error: 'Neplatný požadavek.' }, { status: 400, headers });
    }
    if ((body as { hospitalId: string }).hospitalId !== access.hospitalId) {
      return NextResponse.json({ error: 'Zdravotnické zařízení se změnilo.' }, { status: 409, headers });
    }
    return respond(await finishOverdueCleaning(getSupabaseAdmin(), { hospitalId: access.hospitalId }), 'hospital');
  } catch {
    return NextResponse.json({ error: 'Automatické ukončení úklidu selhalo.' }, { status: 503, headers });
  }
}
