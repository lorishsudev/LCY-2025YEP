import { NextRequest, NextResponse } from 'next/server';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';

// GET /api/tickets?emp_id=XXX - 依工號查詢摸彩券（raffle_ticket）
export async function GET(request: NextRequest) {
  try {
    if (!isSupabaseConfigured || !supabase) {
      return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
    }

    const empId = request.nextUrl.searchParams.get('emp_id')?.trim();
    if (!empId) {
      return NextResponse.json({ error: 'Missing required parameter: emp_id' }, { status: 400 });
    }

    // 工號可能是 A 開頭（不分大小寫輸入）或純數字
    const { data, error } = await supabase
      .from('raffle_ticket')
      .select('serial_no, emp_factory, emp_cname, emp_id, qrcode')
      .eq('emp_id', /^[a-z]/i.test(empId) ? empId.toUpperCase() : empId)
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return NextResponse.json({ error: 'Ticket not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('Error fetching ticket:', error);
    return NextResponse.json({ error: 'Failed to fetch ticket' }, { status: 500 });
  }
}
