import { withSupabase } from 'npm:@supabase/server@^1';

type NotifyMode = 'MANUAL_REVIEW' | 'AUTO_STATUS';
type NotificationTriggerType = 'MANUAL_REVIEW' | 'STATUS_DONE' | 'STATUS_BLOCKED';

const STATUS_LABELS_TH: Record<string, string> = {
  PENDING: 'รอดำเนินการ',
  IN_PROGRESS: 'กำลังดำเนินการ',
  BLOCKED: 'ติดปัญหา',
  DONE: 'เสร็จสิ้น',
};

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getSafeAppUrl(): string | null {
  const raw = Deno.env.get('APP_URL')?.trim();
  if (!raw) return null;
  if (!/^https?:\/\//i.test(raw)) return null;
  return raw.replace(/\/+$/, '');
}

async function sendResendEmail(params: {
  toEmails: string[];
  subject: string;
  text: string;
  html: string;
}): Promise<boolean> {
  const apiKey = Deno.env.get('RESEND_API_KEY')?.trim();
  const fromEmail = Deno.env.get('NOTIFY_FROM_EMAIL')?.trim();
  if (!apiKey || !fromEmail || params.toEmails.length === 0) {
    return false;
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: params.toEmails,
        subject: params.subject,
        text: params.text,
        html: params.html,
      }),
    });
    if (!res.ok) {
      console.error('Resend API request failed with status', res.status);
      return false;
    }
    return true;
  } catch (err) {
    console.error('Resend API error:', err instanceof Error ? err.name : 'unknown');
    return false;
  }
}

async function sendLinePushMessages(textMessage: string): Promise<boolean> {
  const channelAccessToken = Deno.env.get('LINE_CHANNEL_ACCESS_TOKEN')?.trim();
  const rawRecipients = Deno.env.get('LINE_EXECUTIVE_TO')?.trim();
  if (!channelAccessToken || !rawRecipients) {
    return false;
  }

  const recipients = rawRecipients
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id.length > 0);

  if (recipients.length === 0) {
    return false;
  }

  let anySuccess = false;
  for (const to of recipients) {
    try {
      const res = await fetch('https://api.line.me/v2/bot/message/push', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${channelAccessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to,
          messages: [{ type: 'text', text: textMessage.slice(0, 4500) }],
        }),
      });
      if (res.ok) {
        anySuccess = true;
      } else {
        console.error('LINE Messaging API request failed with status', res.status);
      }
    } catch (err) {
      console.error('LINE Messaging API error:', err instanceof Error ? err.name : 'unknown');
    }
  }

  return anySuccess;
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

    const { data: caller, error: callerError } = await ctx.supabaseAdmin
      .from('staff')
      .select('id, full_name, role, is_active, must_change_password')
      .eq('auth_user_id', authUserId)
      .maybeSingle();

    if (callerError || !caller || !caller.is_active || caller.must_change_password) {
      return Response.json(
        { error: 'ไม่มีสิทธิ์ใช้งานฟังก์ชันแจ้งเตือนนี้' },
        { status: 403 },
      );
    }

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return Response.json({ error: 'รูปแบบข้อมูลไม่ถูกต้อง' }, { status: 400 });
    }

    const taskId = typeof body.task_id === 'string' ? body.task_id.trim() : '';
    const mode = body.mode as NotifyMode;
    const rawNote = typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '';

    if (!taskId || (mode !== 'MANUAL_REVIEW' && mode !== 'AUTO_STATUS')) {
      return Response.json({ error: 'ข้อมูลคำขอแจ้งเตือนไม่ครบถ้วน' }, { status: 400 });
    }

    // Fetch non-deleted task
    const { data: task, error: taskError } = await ctx.supabaseAdmin
      .from('tasks')
      .select('id, title, assignee_id, status, progress, due_date, note, is_deleted')
      .eq('id', taskId)
      .eq('is_deleted', false)
      .maybeSingle();

    if (taskError || !task) {
      return Response.json({ error: 'ไม่พบรายการงานที่ระบุ' }, { status: 404 });
    }

    // Authorization per mode
    if (mode === 'MANUAL_REVIEW') {
      if (caller.role !== 'OFFICE_HEAD' && caller.role !== 'SUPER_ADMIN') {
        return Response.json(
          { error: 'เฉพาะหัวหน้าสำนักงานคณบดีหรือผู้ดูแลระบบสูงสุดเท่านั้นที่สามารถส่งแจ้งเตือนงานให้ผู้บริหารตรวจได้' },
          { status: 403 },
        );
      }
    } else {
      // AUTO_STATUS: STAFF (own task only), OFFICE_HEAD, or SUPER_ADMIN
      if (caller.role === 'STAFF' && task.assignee_id !== caller.id) {
        return Response.json({ error: 'ไม่มีสิทธิ์แจ้งเตือนงานของผู้อื่น' }, { status: 403 });
      }
      if (
        caller.role !== 'STAFF' &&
        caller.role !== 'OFFICE_HEAD' &&
        caller.role !== 'SUPER_ADMIN'
      ) {
        return Response.json({ error: 'ไม่มีสิทธิ์เรียกใช้การแจ้งเตือนอัตโนมัติ' }, { status: 403 });
      }
      if (task.status !== 'DONE' && task.status !== 'BLOCKED') {
        return Response.json(
          { ok: true, in_app_count: 0, email_sent: false, line_sent: false },
          { status: 200 },
        );
      }
    }

    // Fetch assignee name for message context
    const { data: assignee } = await ctx.supabaseAdmin
      .from('staff')
      .select('full_name')
      .eq('id', task.assignee_id)
      .maybeSingle();
    const assigneeName = assignee?.full_name ?? 'ไม่ระบุผู้รับผิดชอบ';

    // Fetch active executives
    const { data: executives, error: execError } = await ctx.supabaseAdmin
      .from('staff')
      .select('id, email, full_name')
      .eq('role', 'EXECUTIVE')
      .eq('is_active', true);

    if (execError || !executives || executives.length === 0) {
      return Response.json({
        ok: true,
        in_app_count: 0,
        email_sent: false,
        line_sent: false,
      });
    }

    const recipients = executives.filter((e) => e.id !== caller.id);
    if (recipients.length === 0) {
      return Response.json({
        ok: true,
        in_app_count: 0,
        email_sent: false,
        line_sent: false,
      });
    }

    const triggerType: NotificationTriggerType =
      mode === 'MANUAL_REVIEW'
        ? 'MANUAL_REVIEW'
        : task.status === 'DONE'
          ? 'STATUS_DONE'
          : 'STATUS_BLOCKED';

    const statusLabel = STATUS_LABELS_TH[task.status] ?? task.status;
    const baseHeadline =
      triggerType === 'MANUAL_REVIEW'
        ? 'ขอให้ผู้บริหารตรวจสอบงาน'
        : triggerType === 'STATUS_DONE'
          ? 'งานเสร็จสิ้นแล้ว'
          : 'งานติดปัญหา';

    const detailNote = rawNote || (typeof task.note === 'string' ? task.note.trim().slice(0, 200) : '');
    const inAppMessage =
      triggerType === 'MANUAL_REVIEW'
        ? `ขอให้ตรวจสอบ: ${task.title}${rawNote ? ` (${rawNote})` : ''}`
        : `${baseHeadline}: ${task.title}${detailNote ? ` (${detailNote})` : ''}`;

    let inAppCount = 0;
    if (mode === 'MANUAL_REVIEW') {
      const rows = recipients.map((exec) => ({
        task_id: task.id,
        recipient_id: exec.id,
        sender_id: caller.id,
        trigger_type: 'MANUAL_REVIEW' as const,
        message: inAppMessage,
      }));

      const { error: insertError } = await ctx.supabaseAdmin
        .from('task_notifications')
        .insert(rows);

      if (insertError) {
        return Response.json(
          { error: 'ไม่สามารถบันทึกการแจ้งเตือนภายในระบบได้' },
          { status: 500 },
        );
      }
      inAppCount = rows.length;
    } else {
      // In AUTO_STATUS mode, the database trigger already created in-app rows.
      inAppCount = recipients.length;
    }

    const appUrl = getSafeAppUrl();
    const taskLink = appUrl ? `${appUrl}/#/dashboard?taskId=${encodeURIComponent(task.id)}` : null;

    const subject = `[SafeHouse] ${baseHeadline}: ${task.title}`.slice(0, 180);
    const plainLines = [
      `ระบบติดตามสถานะงาน สำนักงานคณบดี คณะครุศาสตร์ มหาวิทยาลัยราชภัฏเทพสตรี`,
      ``,
      `ประเภทแจ้งเตือน: ${baseHeadline}`,
      `ชื่องาน: ${task.title}`,
      `ผู้รับผิดชอบ: ${assigneeName}`,
      `สถานะ: ${statusLabel} (${task.progress}%)`,
      `กำหนดส่ง: ${task.due_date}`,
      `ผู้แจ้ง: ${caller.full_name}`,
    ];
    if (detailNote) {
      plainLines.push(`ข้อความ/หมายเหตุ: ${detailNote}`);
    }
    if (taskLink) {
      plainLines.push(``, `เปิดดูและกดรับทราบได้ที่: ${taskLink}`);
    }
    const plainText = plainLines.join('\n');

    const htmlBody = `
      <div style="font-family: 'Sarabun', sans-serif; color: #0F2942; line-height: 1.6;">
        <h2 style="margin: 0 0 8px 0; color: #0F2942;">${escapeHtml(baseHeadline)}</h2>
        <p style="margin: 0 0 12px 0; color: #475569; font-size: 13px;">
          ระบบติดตามสถานะงาน สำนักงานคณบดี คณะครุศาสตร์ มหาวิทยาลัยราชภัฏเทพสตรี
        </p>
        <table style="border-collapse: collapse; width: 100%; max-width: 560px; font-size: 14px;">
          <tr><td style="padding: 6px 8px; border: 1px solid #cbd5e1; background: #f8fafc; font-weight: bold;">ชื่องาน</td><td style="padding: 6px 8px; border: 1px solid #cbd5e1;">${escapeHtml(task.title)}</td></tr>
          <tr><td style="padding: 6px 8px; border: 1px solid #cbd5e1; background: #f8fafc; font-weight: bold;">ผู้รับผิดชอบ</td><td style="padding: 6px 8px; border: 1px solid #cbd5e1;">${escapeHtml(assigneeName)}</td></tr>
          <tr><td style="padding: 6px 8px; border: 1px solid #cbd5e1; background: #f8fafc; font-weight: bold;">สถานะ</td><td style="padding: 6px 8px; border: 1px solid #cbd5e1;">${escapeHtml(statusLabel)} (${task.progress}%)</td></tr>
          <tr><td style="padding: 6px 8px; border: 1px solid #cbd5e1; background: #f8fafc; font-weight: bold;">กำหนดส่ง</td><td style="padding: 6px 8px; border: 1px solid #cbd5e1;">${escapeHtml(task.due_date)}</td></tr>
          <tr><td style="padding: 6px 8px; border: 1px solid #cbd5e1; background: #f8fafc; font-weight: bold;">ผู้แจ้ง</td><td style="padding: 6px 8px; border: 1px solid #cbd5e1;">${escapeHtml(caller.full_name)}</td></tr>
          ${detailNote ? `<tr><td style="padding: 6px 8px; border: 1px solid #cbd5e1; background: #f8fafc; font-weight: bold;">ข้อความ/หมายเหตุ</td><td style="padding: 6px 8px; border: 1px solid #cbd5e1;">${escapeHtml(detailNote)}</td></tr>` : ''}
        </table>
        ${taskLink ? `<p style="margin-top: 16px;"><a href="${escapeHtml(taskLink)}" style="display: inline-block; padding: 10px 16px; background: #0F2942; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: bold;">เปิดดูงานและกดรับทราบ</a></p>` : ''}
      </div>
    `.trim();

    const toEmails = recipients
      .map((e) => e.email?.trim())
      .filter((email): email is string => Boolean(email));

    // Best-effort external delivery; never fail the request if secrets are not configured
    const [emailSent, lineSent] = await Promise.all([
      sendResendEmail({
        toEmails,
        subject,
        text: plainText,
        html: htmlBody,
      }),
      sendLinePushMessages(plainText),
    ]);

    return Response.json({
      ok: true,
      in_app_count: inAppCount,
      email_sent: emailSent,
      line_sent: lineSent,
    });
  }),
};
