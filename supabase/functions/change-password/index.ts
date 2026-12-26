import { withSupabase } from 'npm:@supabase/server@^1';

function getPublishableKey(): string | null {
  const named = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');
  if (named) {
    try {
      const parsed = JSON.parse(named) as Record<string, string>;
      if (parsed.default) return parsed.default;
      const first = Object.values(parsed)[0];
      if (first) return first;
    } catch {
      // Fallback to single-key env vars below
    }
  }
  return (
    Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ??
    Deno.env.get('SUPABASE_ANON_KEY') ??
    null
  );
}

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') {
      return Response.json({ error: 'Method not allowed' }, { status: 405 });
    }

    const authUserId =
      ctx.userClaims?.id ??
      (typeof ctx.jwtClaims?.sub === 'string' ? ctx.jwtClaims.sub : null);
    if (!authUserId) {
      return Response.json({ error: 'กรุณาเข้าสู่ระบบใหม่อีกครั้ง' }, { status: 401 });
    }

    let body: { current_password?: unknown; new_password?: unknown };
    try {
      body = await req.json();
    } catch {
      return Response.json({ error: 'รูปแบบข้อมูลไม่ถูกต้อง' }, { status: 400 });
    }

    const currentPassword =
      typeof body.current_password === 'string' ? body.current_password : '';
    const newPassword =
      typeof body.new_password === 'string' ? body.new_password : '';

    if (!currentPassword || !newPassword) {
      return Response.json(
        { error: 'กรุณากรอกรหัสผ่านปัจจุบันและรหัสผ่านใหม่ให้ครบถ้วน' },
        { status: 400 },
      );
    }

    if (newPassword.length < 8) {
      return Response.json(
        { error: 'รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 8 ตัวอักษร' },
        { status: 400 },
      );
    }

    if (newPassword === currentPassword) {
      return Response.json(
        { error: 'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านปัจจุบัน' },
        { status: 400 },
      );
    }

    const { data: staff, error: staffError } = await ctx.supabaseAdmin
      .from('staff')
      .select('id, email, is_active')
      .eq('auth_user_id', authUserId)
      .maybeSingle();

    if (staffError || !staff || !staff.is_active) {
      return Response.json(
        { error: 'บัญชีนี้ถูกระงับหรือไม่พบข้อมูลบุคลากรที่ใช้งานอยู่' },
        { status: 403 },
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')?.replace(/\/+$/, '');
    const publishableKey = getPublishableKey();
    if (!supabaseUrl || !publishableKey) {
      return Response.json(
        { error: 'การตั้งค่าระบบยืนยันตัวตนไม่สมบูรณ์' },
        { status: 500 },
      );
    }

    // Verify current password against Supabase Auth before updating
    const verifyRes = await fetch(
      `${supabaseUrl}/auth/v1/token?grant_type=password`,
      {
        method: 'POST',
        headers: {
          apikey: publishableKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: staff.email,
          password: currentPassword,
        }),
      },
    );

    if (!verifyRes.ok) {
      return Response.json(
        { error: 'รหัสผ่านปัจจุบันไม่ถูกต้อง' },
        { status: 400 },
      );
    }

    const { error: updateAuthError } =
      await ctx.supabaseAdmin.auth.admin.updateUserById(authUserId, {
        password: newPassword,
      });

    if (updateAuthError) {
      return Response.json(
        { error: 'ไม่สามารถอัปเดตรหัสผ่านได้ กรุณาลองใหม่อีกครั้ง' },
        { status: 500 },
      );
    }

    const { error: updateStaffError } = await ctx.supabaseAdmin
      .from('staff')
      .update({ must_change_password: false })
      .eq('id', staff.id);

    if (updateStaffError) {
      return Response.json(
        { error: 'อัปเดตรหัสผ่านสำเร็จ แต่ไม่สามารถบันทึกสถานะบัญชีได้' },
        { status: 500 },
      );
    }

    return Response.json({ ok: true });
  }),
};
