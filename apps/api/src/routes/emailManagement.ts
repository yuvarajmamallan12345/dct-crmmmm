import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '@dct-crm/db';
import { authenticate, AuthRequest } from '../middleware/auth';
import { auditLog } from '../middleware/audit';
import {
  EmailConfigurationError,
  emailSettingsSchema,
  emailTemplateSchema,
  getEmailDashboard,
  getEmailSettings,
  manualEmailSchema,
  manualRetryEmail,
  renderEmailTemplate,
  sanitizeEmailHtml,
  saveEmailSettings,
  sendManualEmail,
  testStoredSmtpConnection,
} from '../services/emailManagement';

const router = Router();
router.use(authenticate);

function requireAdministrator(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.user?.isSuperAdmin && !req.user?.isAdmin) {
    return res.status(403).json({
      success: false,
      code: 'NO_PERMISSION',
      message: 'Administrator access is required',
      error: 'Administrator access is required',
    });
  }
  next();
}

router.use(requireAdministrator);

function zodFailure(res: Response, error: z.ZodError) {
  return res.status(400).json({
    success: false,
    code: 'VALIDATION_ERROR',
    message: error.errors[0]?.message || 'Invalid request.',
    fieldErrors: error.errors.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    })),
  });
}

router.get('/dashboard', async (req: AuthRequest, res: Response) => {
  try {
    res.json({ success: true, data: await getEmailDashboard(req.tenantId!) });
  } catch (error) {
    console.error('Email dashboard error:', error);
    res.status(500).json({ success: false, code: 'EMAIL_DASHBOARD_FAILED', message: 'Failed to load email dashboard.', error: 'Failed to load email dashboard.' });
  }
});

router.get('/settings', async (req: AuthRequest, res: Response) => {
  try {
    res.json({ success: true, data: await getEmailSettings(req.tenantId!) });
  } catch (error) {
    console.error('Get email settings error:', error);
    res.status(500).json({ success: false, code: 'EMAIL_SETTINGS_FAILED', message: 'Failed to load email settings.', error: 'Failed to load email settings.' });
  }
});

router.put('/settings', async (req: AuthRequest, res: Response) => {
  try {
    const input = emailSettingsSchema.parse(req.body || {});
    const data = await saveEmailSettings(req.tenantId!, input);
    await auditLog(req.tenantId!, req.user!.id, 'UPDATE', 'EmailSettings', req.tenantId!, undefined, { isActive: input.isActive, smtpHost: input.smtpHost, smtpPort: input.smtpPort });
    res.json({ success: true, message: 'Email settings saved.', data });
  } catch (error) {
    if (error instanceof z.ZodError) return zodFailure(res, error);
    if (error instanceof EmailConfigurationError) {
      return res.status(400).json({ success: false, code: 'INVALID_SMTP_SETTINGS', message: error.message, error: error.message });
    }
    console.error('Save email settings error:', error);
    res.status(500).json({ success: false, code: 'EMAIL_SETTINGS_SAVE_FAILED', message: 'Failed to save email settings.', error: 'Failed to save email settings.' });
  }
});

router.post('/settings/test', async (req: AuthRequest, res: Response) => {
  try {
    const data = await testStoredSmtpConnection(req.tenantId!);
    res.json({ success: true, message: 'SMTP connection succeeded.', data });
  } catch (error) {
    if (error instanceof EmailConfigurationError) {
      return res.status(400).json({ success: false, code: 'SMTP_TEST_FAILED', message: error.message, error: error.message });
    }
    console.error('SMTP test error:', error);
    const message = error instanceof Error ? error.message : 'SMTP connection failed.';
    res.status(502).json({ success: false, code: 'SMTP_TEST_FAILED', message, error: message });
  }
});

router.get('/templates', async (req: AuthRequest, res: Response) => {
  try {
    const templates = await prisma.emailTemplate.findMany({
      where: { tenantId: req.tenantId! },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });
    res.json({ success: true, data: templates });
  } catch (error) {
    console.error('List email templates error:', error);
    res.status(500).json({ success: false, code: 'EMAIL_TEMPLATES_FAILED', message: 'Failed to load email templates.', error: 'Failed to load email templates.' });
  }
});

router.post('/templates', async (req: AuthRequest, res: Response) => {
  try {
    const input = emailTemplateSchema.parse(req.body || {});
    const htmlContent = sanitizeEmailHtml(input.htmlContent);
    if (!htmlContent) {
      return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'HTML content is empty after sanitization.' });
    }
    renderEmailTemplate(input.subject, htmlContent, {
      customer_name: 'Customer',
      customer_email: 'customer@example.com',
      company_name: 'Company',
      lead_id: 'LEAD-1',
    });
    const template = await prisma.emailTemplate.create({
      data: { tenantId: req.tenantId!, ...input, htmlContent },
    });
    await auditLog(req.tenantId!, req.user!.id, 'CREATE', 'EmailTemplate', template.id);
    res.status(201).json({ success: true, data: template });
  } catch (error) {
    if (error instanceof z.ZodError) return zodFailure(res, error);
    if (error instanceof EmailConfigurationError) {
      return res.status(400).json({ success: false, code: 'INVALID_TEMPLATE', message: error.message });
    }
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      return res.status(409).json({ success: false, code: 'EMAIL_TEMPLATE_EXISTS', message: 'A template with this category and name already exists.' });
    }
    console.error('Create email template error:', error);
    res.status(500).json({ success: false, code: 'EMAIL_TEMPLATE_CREATE_FAILED', message: 'Failed to create email template.', error: 'Failed to create email template.' });
  }
});

router.put('/templates/:id', async (req: AuthRequest, res: Response) => {
  try {
    const input = emailTemplateSchema.parse(req.body || {});
    const htmlContent = sanitizeEmailHtml(input.htmlContent);
    if (!htmlContent) {
      return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'HTML content is empty after sanitization.' });
    }
    renderEmailTemplate(input.subject, htmlContent, {
      customer_name: 'Customer',
      customer_email: 'customer@example.com',
      company_name: 'Company',
      lead_id: 'LEAD-1',
    });
    const existing = await prisma.emailTemplate.findFirst({
      where: { id: req.params.id, tenantId: req.tenantId! },
    });
    if (!existing) return res.status(404).json({ success: false, code: 'EMAIL_TEMPLATE_NOT_FOUND', message: 'Email template not found.' });
    const template = await prisma.emailTemplate.update({
      where: { id: existing.id },
      data: { ...input, htmlContent },
    });
    await auditLog(req.tenantId!, req.user!.id, 'UPDATE', 'EmailTemplate', template.id);
    res.json({ success: true, data: template });
  } catch (error) {
    if (error instanceof z.ZodError) return zodFailure(res, error);
    if (error instanceof EmailConfigurationError) {
      return res.status(400).json({ success: false, code: 'INVALID_TEMPLATE', message: error.message });
    }
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      return res.status(409).json({ success: false, code: 'EMAIL_TEMPLATE_EXISTS', message: 'A template with this category and name already exists.' });
    }
    console.error('Update email template error:', error);
    res.status(500).json({ success: false, code: 'EMAIL_TEMPLATE_UPDATE_FAILED', message: 'Failed to update email template.', error: 'Failed to update email template.' });
  }
});

router.delete('/templates/:id', async (req: AuthRequest, res: Response) => {
  try {
    const existing = await prisma.emailTemplate.findFirst({
      where: { id: req.params.id, tenantId: req.tenantId! },
    });
    if (!existing) return res.status(404).json({ success: false, code: 'EMAIL_TEMPLATE_NOT_FOUND', message: 'Email template not found.' });
    await prisma.emailTemplate.delete({ where: { id: existing.id } });
    await auditLog(req.tenantId!, req.user!.id, 'DELETE', 'EmailTemplate', existing.id);
    res.json({ success: true, message: 'Email template deleted.' });
  } catch (error) {
    console.error('Delete email template error:', error);
    res.status(500).json({ success: false, code: 'EMAIL_TEMPLATE_DELETE_FAILED', message: 'Failed to delete email template.', error: 'Failed to delete email template.' });
  }
});

router.post('/templates/:id/preview', async (req: AuthRequest, res: Response) => {
  try {
    const template = await prisma.emailTemplate.findFirst({
      where: { id: req.params.id, tenantId: req.tenantId! },
    });
    if (!template) return res.status(404).json({ success: false, code: 'EMAIL_TEMPLATE_NOT_FOUND', message: 'Email template not found.' });
    const settings = await prisma.emailSettings.findUnique({ where: { tenantId: req.tenantId! } });
    const rendered = renderEmailTemplate(template.subject, template.htmlContent, {
      customer_name: 'Sample Customer',
      customer_email: 'customer@example.com',
      company_name: settings?.companyName || 'Company',
      lead_id: 'LEAD-000001',
    });
    res.json({ success: true, data: rendered });
  } catch (error) {
    if (error instanceof EmailConfigurationError) {
      return res.status(400).json({ success: false, code: 'INVALID_TEMPLATE', message: error.message });
    }
    console.error('Preview email template error:', error);
    res.status(500).json({ success: false, code: 'EMAIL_TEMPLATE_PREVIEW_FAILED', message: 'Failed to preview email template.' });
  }
});

router.post('/templates/:id/test', async (req: AuthRequest, res: Response) => {
  try {
    const template = await prisma.emailTemplate.findFirst({
      where: { id: req.params.id, tenantId: req.tenantId!, isActive: true },
    });
    if (!template) return res.status(404).json({ success: false, code: 'EMAIL_TEMPLATE_NOT_FOUND', message: 'Active email template not found.' });
    const settings = await prisma.emailSettings.findUnique({ where: { tenantId: req.tenantId! } });
    if (!settings?.isActive) return res.status(400).json({ success: false, code: 'SMTP_NOT_CONFIGURED', message: 'Configure and activate SMTP before sending a test email.' });
    const recipient = z.string().trim().email().parse(req.body?.recipient || settings.companyEmail);
    const outbox = await sendManualEmail({
      tenantId: req.tenantId!,
      recipient,
      templateId: template.id,
      category: template.category,
      referenceId: 'TEST',
    });
    res.status(201).json({ success: true, message: 'Test email queued.', data: outbox });
  } catch (error) {
    if (error instanceof z.ZodError) return zodFailure(res, error);
    if (error instanceof EmailConfigurationError) {
      return res.status(400).json({ success: false, code: 'EMAIL_TEST_FAILED', message: error.message });
    }
    console.error('Test email template error:', error);
    res.status(500).json({ success: false, code: 'EMAIL_TEST_FAILED', message: 'Failed to queue test email.' });
  }
});

router.get('/history', async (req: AuthRequest, res: Response) => {
  try {
    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '20'), 10) || 20));
    const status = typeof req.query.status === 'string' && ['PENDING', 'RETRYING', 'SENT', 'FAILED'].includes(req.query.status)
      ? req.query.status as 'PENDING' | 'RETRYING' | 'SENT' | 'FAILED'
      : undefined;
    const category = typeof req.query.category === 'string' && ['LEAD_WELCOME', 'BOOKING_CONFIRMATION', 'GENERAL'].includes(req.query.category)
      ? req.query.category as 'LEAD_WELCOME' | 'BOOKING_CONFIRMATION' | 'GENERAL'
      : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const where = {
      tenantId: req.tenantId!,
      ...(status ? { status } : {}),
      ...(category ? { category } : {}),
      ...(search ? {
        OR: [
          { recipient: { contains: search, mode: 'insensitive' as const } },
          { subject: { contains: search, mode: 'insensitive' as const } },
          { referenceId: { contains: search, mode: 'insensitive' as const } },
        ],
      } : {}),
    };
    const [items, total] = await Promise.all([
      prisma.emailLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: { template: { select: { id: true, name: true, category: true } }, outbox: { select: { id: true, nextAttemptAt: true } } },
      }),
      prisma.emailLog.count({ where }),
    ]);
    res.json({ success: true, data: items, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  } catch (error) {
    console.error('Email history error:', error);
    res.status(500).json({ success: false, code: 'EMAIL_HISTORY_FAILED', message: 'Failed to load email history.', error: 'Failed to load email history.' });
  }
});

router.post('/send', async (req: AuthRequest, res: Response) => {
  try {
    const input = manualEmailSchema.parse(req.body || {});
    const outbox = await sendManualEmail({ tenantId: req.tenantId!, ...input });
    await auditLog(req.tenantId!, req.user!.id, 'CREATE', 'EmailOutbox', outbox.id);
    res.status(201).json({ success: true, message: 'Email queued successfully.', data: outbox });
  } catch (error) {
    if (error instanceof z.ZodError) return zodFailure(res, error);
    if (error instanceof EmailConfigurationError) {
      return res.status(400).json({ success: false, code: 'EMAIL_SEND_FAILED', message: error.message, error: error.message });
    }
    console.error('Manual email send error:', error);
    res.status(500).json({ success: false, code: 'EMAIL_SEND_FAILED', message: 'Failed to queue email.', error: 'Failed to queue email.' });
  }
});

router.post('/history/:id/retry', async (req: AuthRequest, res: Response) => {
  try {
    const log = await manualRetryEmail(req.tenantId!, req.params.id);
    if (!log) return res.status(404).json({ success: false, code: 'EMAIL_LOG_NOT_FOUND', message: 'Email log not found.' });
    await auditLog(req.tenantId!, req.user!.id, 'UPDATE', 'EmailLog', log.id);
    res.json({ success: true, message: 'Email retry has been scheduled.', data: log });
  } catch (error) {
    if (error instanceof EmailConfigurationError) {
      return res.status(409).json({ success: false, code: 'EMAIL_RETRY_FAILED', message: error.message });
    }
    console.error('Retry email error:', error);
    res.status(500).json({ success: false, code: 'EMAIL_RETRY_FAILED', message: 'Failed to retry email.', error: 'Failed to retry email.' });
  }
});

export default router;
