import { NextRequest, NextResponse } from 'next/server';
import { requireHospitalAccess } from '@/lib/hospital/access';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { isSuperAdminRole } from '@/lib/auth/roles';
import { parseComparisonRanges, validPeriodSummary } from '@/lib/statistics-comparison-summary';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'private, no-store' };
export async function GET(request: NextRequest) {
  const access = await requireHospitalAccess(request);
  if (access instanceof NextResponse) return access;
  const ranges = parseComparisonRanges(request.nextUrl.searchParams);
  if (!ranges) return NextResponse.json({ error: 'Neplatné období statistik.' }, { status: 400, headers });
  try {
    const admin = getSupabaseAdmin();
    if (!isSuperAdminRole(access.user.role)) {
      const { data: module, error } = await admin.from('app_modules').select('is_enabled,allowed_roles')
        .eq('hospital_id', access.hospitalId).eq('id', 'statistics').maybeSingle();
      if (error) throw error;
      if (!module || module.is_enabled === false || !Array.isArray(module.allowed_roles) || !module.allowed_roles.includes(access.user.role)) {
        return NextResponse.json({ error: 'Ke statistikám nemáte přidělený přístup.' }, { status: 403, headers });
      }
    }
    const summaries = await Promise.all(ranges.map(async range => {
      const { data, error } = await admin.rpc('statistics_period_summary', {
        p_hospital_id: access.hospitalId, p_from: range.from, p_to: range.to,
      });
      if (error || !validPeriodSummary(data)) throw new Error('Summary unavailable');
      return data;
    }));
    const metric = ({ operations, emergencies, averageOperationMinutes }: typeof summaries[number]) => ({ operations, emergencies, averageOperationMinutes });
    return NextResponse.json({ hospitalId: access.hospitalId, comparison: {
      current: metric(summaries[0]), previous: metric(summaries[1]),
      lastYear: summaries[2].hasData ? metric(summaries[2]) : null,
    } }, { headers });
  } catch {
    // Rolling deployment: clients keep the exact previous read path until the
    // summary function is installed. Failures never become invented zeroes.
    return NextResponse.json({ error: 'Souhrn statistik není dostupný.' }, { status: 503, headers });
  }
}
