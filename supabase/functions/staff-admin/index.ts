import { withSupabase } from 'npm:@supabase/server@^1';

type StaffRole = 'SUPER_ADMIN' | 'EXECUTIVE' | 'OFFICE_HEAD' | 'STAFF';

const VALID_ROLES = new Set<StaffRole>(['SUPER_ADMIN', 'EXECUTIVE', 'OFFICE_HEAD', 'STAFF']);
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function isNonEmptyString(val: unknown): val is string {
  return typeof val === 'string' && val.trim().length > 0;
}

function isValidRole(val: unknown): val is StaffRole {
  return typeof val === 'string' && VALID_ROLES.has(val as StaffRole);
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

    // Verify caller is an active OFFICE_HEAD or SUPER_ADMIN who completed first-login password setup
    const { data: caller, error: callerError } = await ctx.supabaseAdmin
      .from('staff')
      .select('id, role, is_active, must_change_password')
      .eq('auth_user_id', authUserId)
      .maybeSingle();

    if (
      callerError ||
      !caller ||
      !caller.is_active ||
      caller.must_change_password ||
      (caller.role !== 'OFFICE_HEAD' && caller.role !== 'SUPER_ADMIN')
    ) {
      return Response.json(
        { error: 'เฉพาะผู้ดูแลระบบสูงสุดหรือหัวหน้าสำนักงานคณบดีที่ใช้งานอยู่เท่านั้นที่มีสิทธิ์จัดการบุคลากร' },
        { status: 403 },
      );
    }

    const isSuperAdmin = caller.role === 'SUPER_ADMIN';

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return Response.json({ error: 'รูปแบบข้อมูลไม่ถูกต้อง' }, { status: 400 });
    }

    const action = typeof body.action === 'string' ? body.action : '';

    if (action === 'create') {
      const fullName = isNonEmptyString(body.full_name) ? body.full_name.trim() : '';
      const position = isNonEmptyString(body.position) ? body.position.trim() : '';
      const positionLevel =
        typeof body.position_level === 'string' && body.position_level.trim()
          ? body.position_level.trim()
          : null;
      const unit = isNonEmptyString(body.unit) ? body.unit.trim() : '';
      const email = isNonEmptyString(body.email) ? body.email.trim().toLowerCase() : '';
      const role = body.role;
      const tempPassword = typeof body.temp_password === 'string' ? body.temp_password : '';
      const sortOrder = Number.isFinite(Number(body.sort_order)) ? Number(body.sort_order) : 0;

      if (!fullName || !position || !unit || !email || !isValidRole(role)) {
        return Response.json({ error: 'กรุณากรอกข้อมูลบุคลากรที่จำเป็นให้ครบถ้วน' }, { status: 400 });
      }
      if (!isSuperAdmin && role === 'SUPER_ADMIN') {
        return Response.json(
          { error: 'เฉพาะผู้ดูแลระบบสูงสุดเท่านั้นที่สามารถสร้างบัญชีผู้ดูแลระบบสูงสุดได้' },
          { status: 403 },
        );
      }
      if (!EMAIL_RE.test(email)) {
        return Response.json({ error: 'รูปแบบอีเมลไม่ถูกต้อง' }, { status: 400 });
      }
      if (tempPassword.length < 8) {
        return Response.json(
          { error: 'รหัสผ่านชั่วคราวต้องมีความยาวอย่างน้อย 8 ตัวอักษร' },
          { status: 400 },
        );
      }

      const { data: createdAuth, error: authCreateError } =
        await ctx.supabaseAdmin.auth.admin.createUser({
          email,
          password: tempPassword,
          email_confirm: true,
          user_metadata: { role },
        });

      if (authCreateError || !createdAuth?.user?.id) {
        const isDuplicate =
          authCreateError?.message?.toLowerCase().includes('already') ||
          authCreateError?.status === 422;
        return Response.json(
          {
            error: isDuplicate
              ? 'อีเมลนี้มีบัญชีในระบบแล้ว'
              : 'ไม่สามารถสร้างบัญชีผู้ใช้งานได้',
          },
          { status: isDuplicate ? 409 : 400 },
        );
      }

      const createdAuthUserId = createdAuth.user.id;
      const { data: insertedStaff, error: staffInsertError } = await ctx.supabaseAdmin
        .from('staff')
        .insert({
          auth_user_id: createdAuthUserId,
          full_name: fullName,
          position,
          position_level: positionLevel,
          unit,
          email,
          role,
          is_active: true,
          must_change_password: true,
          sort_order: sortOrder,
        })
        .select()
        .single();

      if (staffInsertError) {
        // Roll back Auth user to avoid orphaned accounts
        await ctx.supabaseAdmin.auth.admin.deleteUser(createdAuthUserId);
        const isDuplicate = staffInsertError.code === '23505';
        return Response.json(
          {
            error: isDuplicate
              ? 'อีเมลนี้มีข้อมูลบุคลากรในระบบแล้ว'
              : 'ไม่สามารถบันทึกข้อมูลบุคลากรได้',
          },
          { status: isDuplicate ? 409 : 400 },
        );
      }

      return Response.json({ staff: insertedStaff }, { status: 201 });
    }

    if (action === 'update') {
      const staffId = isNonEmptyString(body.staff_id) ? body.staff_id.trim() : '';
      const fullName = isNonEmptyString(body.full_name) ? body.full_name.trim() : '';
      const position = isNonEmptyString(body.position) ? body.position.trim() : '';
      const positionLevel =
        typeof body.position_level === 'string' && body.position_level.trim()
          ? body.position_level.trim()
          : null;
      const unit = isNonEmptyString(body.unit) ? body.unit.trim() : '';
      const role = body.role;
      const sortOrder = Number.isFinite(Number(body.sort_order)) ? Number(body.sort_order) : 0;

      if (!staffId || !fullName || !position || !unit || !isValidRole(role)) {
        return Response.json({ error: 'กรุณากรอกข้อมูลแก้ไขให้ครบถ้วน' }, { status: 400 });
      }
      if (staffId === caller.id && role !== caller.role) {
        return Response.json(
          { error: 'ไม่สามารถเปลี่ยนบทบาทของตนเองออกจากบทบาทปัจจุบันได้' },
          { status: 400 },
        );
      }

      const { data: target, error: targetError } = await ctx.supabaseAdmin
        .from('staff')
        .select('id, role')
        .eq('id', staffId)
        .maybeSingle();

      if (targetError || !target) {
        return Response.json({ error: 'ไม่พบข้อมูลบุคลากร' }, { status: 404 });
      }
      if (!isSuperAdmin && (target.role === 'SUPER_ADMIN' || role === 'SUPER_ADMIN')) {
        return Response.json(
          { error: 'เฉพาะผู้ดูแลระบบสูงสุดเท่านั้นที่สามารถแก้ไขหรือกำหนดบทบาทผู้ดูแลระบบสูงสุดได้' },
          { status: 403 },
        );
      }

      // Use caller's RLS-scoped client so activity_logs records actor_id = caller.id
      const { data: updatedStaff, error: updateError } = await ctx.supabase
        .from('staff')
        .update({
          full_name: fullName,
          position,
          position_level: positionLevel,
          unit,
          role,
          sort_order: sortOrder,
        })
        .eq('id', staffId)
        .select()
        .single();

      if (updateError || !updatedStaff) {
        return Response.json(
          { error: 'ไม่สามารถอัปเดตข้อมูลบุคลากรได้' },
          { status: 400 },
        );
      }

      return Response.json({ staff: updatedStaff });
    }

    if (action === 'reset_password') {
      const staffId = isNonEmptyString(body.staff_id) ? body.staff_id.trim() : '';
      const tempPassword = typeof body.temp_password === 'string' ? body.temp_password : '';

      if (!staffId || tempPassword.length < 8) {
        return Response.json(
          { error: 'รหัสผ่านชั่วคราวต้องมีความยาวอย่างน้อย 8 ตัวอักษร' },
          { status: 400 },
        );
      }

      const { data: target, error: targetError } = await ctx.supabaseAdmin
        .from('staff')
        .select('id, auth_user_id, is_active, role')
        .eq('id', staffId)
        .maybeSingle();

      if (targetError || !target || !target.auth_user_id) {
        return Response.json(
          { error: 'ไม่พบบัญชีผู้ใช้ของบุคลากรที่ระบุ' },
          { status: 404 },
        );
      }
      if (!isSuperAdmin && target.role === 'SUPER_ADMIN') {
        return Response.json(
          { error: 'เฉพาะผู้ดูแลระบบสูงสุดเท่านั้นที่สามารถรีเซ็ตรหัสผ่านบัญชีผู้ดูแลระบบสูงสุดได้' },
          { status: 403 },
        );
      }

      const { error: resetAuthError } =
        await ctx.supabaseAdmin.auth.admin.updateUserById(target.auth_user_id, {
          password: tempPassword,
        });

      if (resetAuthError) {
        return Response.json(
          { error: 'ไม่สามารถรีเซ็ตรหัสผ่านได้' },
          { status: 500 },
        );
      }

      const { error: flagError } = await ctx.supabase
        .from('staff')
        .update({ must_change_password: true })
        .eq('id', target.id);

      if (flagError) {
        return Response.json(
          { error: 'รีเซ็ตรหัสผ่านแล้ว แต่ไม่สามารถตั้งค่าบังคับเปลี่ยนรหัสได้' },
          { status: 500 },
        );
      }

      return Response.json({ ok: true });
    }

    if (action === 'deactivate') {
      const staffId = isNonEmptyString(body.staff_id) ? body.staff_id.trim() : '';
      if (!staffId) {
        return Response.json({ error: 'กรุณาระบุบุคลากรที่ต้องการระงับ' }, { status: 400 });
      }
      if (staffId === caller.id) {
        return Response.json(
          { error: 'ไม่สามารถระงับบัญชีของตนเองได้' },
          { status: 400 },
        );
      }

      const { data: target, error: targetError } = await ctx.supabaseAdmin
        .from('staff')
        .select('id, auth_user_id, is_active, role')
        .eq('id', staffId)
        .maybeSingle();

      if (targetError || !target) {
        return Response.json({ error: 'ไม่พบข้อมูลบุคลากร' }, { status: 404 });
      }
      if (!isSuperAdmin && target.role === 'SUPER_ADMIN') {
        return Response.json(
          { error: 'เฉพาะผู้ดูแลระบบสูงสุดเท่านั้นที่สามารถระงับบัญชีผู้ดูแลระบบสูงสุดได้' },
          { status: 403 },
        );
      }

      const { error: deactivateError } = await ctx.supabase
        .from('staff')
        .update({ is_active: false })
        .eq('id', target.id);

      if (deactivateError) {
        return Response.json(
          { error: 'ไม่สามารถระงับข้อมูลบุคลากรได้' },
          { status: 500 },
        );
      }

      if (target.auth_user_id) {
        const { error: banError } =
          await ctx.supabaseAdmin.auth.admin.updateUserById(target.auth_user_id, {
            ban_duration: '876000h',
          });
        if (banError) {
          return Response.json(
            { error: 'ปิดใช้งานข้อมูลบุคลากรแล้ว แต่ไม่สามารถระงับการเข้าสู่ระบบได้' },
            { status: 500 },
          );
        }
      }

      return Response.json({ ok: true });
    }

    if (action === 'reactivate') {
      const staffId = isNonEmptyString(body.staff_id) ? body.staff_id.trim() : '';
      if (!staffId) {
        return Response.json({ error: 'กรุณาระบุบุคลากรที่ต้องการเปิดใช้งาน' }, { status: 400 });
      }

      const { data: target, error: targetError } = await ctx.supabaseAdmin
        .from('staff')
        .select('id, auth_user_id, role')
        .eq('id', staffId)
        .maybeSingle();

      if (targetError || !target) {
        return Response.json({ error: 'ไม่พบข้อมูลบุคลากร' }, { status: 404 });
      }
      if (!isSuperAdmin && target.role === 'SUPER_ADMIN') {
        return Response.json(
          { error: 'เฉพาะผู้ดูแลระบบสูงสุดเท่านั้นที่สามารถเปิดใช้งานบัญชีผู้ดูแลระบบสูงสุดได้' },
          { status: 403 },
        );
      }

      const { error: reactivateError } = await ctx.supabase
        .from('staff')
        .update({ is_active: true })
        .eq('id', target.id);

      if (reactivateError) {
        return Response.json(
          { error: 'ไม่สามารถเปิดใช้งานข้อมูลบุคลากรได้' },
          { status: 500 },
        );
      }

      if (target.auth_user_id) {
        const { error: unbanError } =
          await ctx.supabaseAdmin.auth.admin.updateUserById(target.auth_user_id, {
            ban_duration: 'none',
          });
        if (unbanError) {
          return Response.json(
            { error: 'เปิดใช้งานข้อมูลบุคลากรแล้ว แต่ไม่สามารถปลดระงับการเข้าสู่ระบบได้' },
            { status: 500 },
          );
        }
      }

      return Response.json({ ok: true });
    }

    return Response.json({ error: 'ไม่รู้จักคำสั่งที่ส่งมา' }, { status: 400 });
  }),
};
