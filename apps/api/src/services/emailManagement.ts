import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';
import * as nodemailer from 'nodemailer';
import sanitizeHtml from 'sanitize-html';
import { z } from 'zod';
import { prisma } from '@dct-crm/db';

export type EmailCategory = 'LEAD_WELCOME' | 'BOOKING_CONFIRMATION' | 'GENERAL';
export type EmailDeliveryStatus = 'PENDING' | 'RETRYING' | 'SENT' | 'FAILED';

export class EmailConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmailConfigurationError';
  }
}

export const emailSettingsSchema = z.object({
  smtpHost: z.string().trim().min(1).max(253),
  smtpPort: z.coerce.number().int().min(1).max(65535),
  smtpUsername: z.string().trim().min(1).max(254),
  smtpPassword: z.string().max(4096).optional(),
  companyName: z.string().trim().min(1).max(160),
  companyEmail: z.string().trim().email().max(254),
  isActive: z.boolean().default(true),
});

export const emailTemplateSchema = z.object({
  name: z.string().trim().min(1).max(160),
  category: z.enum(['LEAD_WELCOME', 'BOOKING_CONFIRMATION', 'GENERAL']),
  subject: z.string().trim().min(1).max(998),
  htmlContent: z.string().trim().min(1).max(500000),
  isActive: z.boolean().default(true),
});

export const manualEmailSchema = z.object({
  recipient: z.string().trim().email().max(254),
  templateId: z.string().trim().min(1).optional(),
  category: z.enum(['LEAD_WELCOME', 'BOOKING_CONFIRMATION', 'GENERAL']).default('GENERAL'),
  subject: z.string().trim().min(1).max(998).optional(),
  htmlContent: z.string().trim().min(1).max(500000).optional(),
  referenceId: z.string().trim().max(200).optional(),
  variables: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
});

const EMAIL_ENCRYPTION_VERSION = 1;
const MAX_ATTEMPTS = 5;

function encryptionKey() {
  const encoded = process.env.API_KEY_ENCRYPTION_SECRET;
  if (!encoded) throw new EmailConfigurationError('API_KEY_ENCRYPTION_SECRET is not configured.');
  const key = Buffer.from(encoded, 'base64');
  const normalized = key.toString('base64').replace(/=+$/, '');
  if (key.length !== 32 || normalized !== encoded.replace(/=+$/, '')) {
    throw new EmailConfigurationError('API_KEY_ENCRYPTION_SECRET must be a base64-encoded 32-byte value.');
  }
  return key;
}

export function encryptSmtpPassword(password: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()]);
  return {
    encrypted: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
  };
}

export function decryptSmtpPassword(record: {
  smtpPasswordEncrypted: string;
  smtpPasswordIv: string;
  smtpPasswordTag: string;
  encryptionKeyVersion: number;
}) {
  if (record.encryptionKeyVersion !== EMAIL_ENCRYPTION_VERSION) {
    throw new EmailConfigurationError('The SMTP password uses an unsupported encryption-key version.');
  }
  try {
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(record.smtpPasswordIv, 'base64'));
    decipher.setAuthTag(Buffer.from(record.smtpPasswordTag, 'base64'));
    return Buffer.concat([
      decipher.update(Buffer.from(record.smtpPasswordEncrypted, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  } catch (error) {
    if (error instanceof EmailConfigurationError) throw error;
    throw new EmailConfigurationError('SMTP password decryption failed.');
  }
}

export function sanitizeEmailHtml(html: string) {
  return sanitizeHtml(html, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat([
      'img', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'div', 'span',
    ]),
    allowedAttributes: {
      ...sanitizeHtml.defaults.allowedAttributes,
      '*': ['style', 'class', 'align', 'valign'],
      img: ['src', 'alt', 'title', 'width', 'height'],
      a: ['href', 'name', 'target', 'rel'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowProtocolRelative: false,
  }).trim();
}

export function renderEmailTemplate(
  subject: string,
  html: string,
  variables: Record<string, string | number | boolean>,
) {
  const allowed = new Set([
    'customer_name', 'customer_email', 'company_name', 'lead_id',
  ]);
  const replacement = (placeholder: string) => {
    if (!allowed.has(placeholder)) return '';
    const value = variables[placeholder];
    return value === undefined || value === null ? '' : String(value);
  };
  const render = (value: string) => value.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, name: string) =>
    replacement(name));
  const renderedSubject = render(subject).replace(/[\r\n]/g, ' ').replace(/<[^>]*>/g, '').trim();
  const renderedHtml = sanitizeEmailHtml(render(html));
  if (!renderedSubject || !renderedHtml) {
    throw new EmailConfigurationError('Template rendered to an empty subject or body.');
  }
  return { subject: renderedSubject, html: renderedHtml };
}

export async function testSmtpConnection(settings: {
  smtpHost: string;
  smtpPort: number;
  smtpUsername: string;
  smtpPassword: string;
}) {
  const transport = nodemailer.createTransport({
    host: settings.smtpHost,
    port: settings.smtpPort,
    secure: settings.smtpPort === 465,
    auth: { user: settings.smtpUsername, pass: settings.smtpPassword },
  });
  try {
    await transport.verify();
  } finally {
    transport.close();
  }
}

export async function getEmailSettings(tenantId: string) {
  const settings = await prisma.emailSettings.findUnique({
    where: { tenantId },
  });
  if (!settings) return null;
  return {
    smtpHost: settings.smtpHost,
    smtpPort: settings.smtpPort,
    smtpUsername: settings.smtpUsername,
    smtpPassword: '',
    passwordConfigured: true,
    companyName: settings.companyName,
    companyEmail: settings.companyEmail,
    isActive: settings.isActive,
  };
}

export async function saveEmailSettings(tenantId: string, input: z.infer<typeof emailSettingsSchema>) {
  const existing = await prisma.emailSettings.findUnique({ where: { tenantId } });
  let password = input.smtpPassword;
  if (!password && existing) {
    password = decryptSmtpPassword(existing);
  }
  if (!password) throw new EmailConfigurationError('SMTP password is required when configuring email for the first time.');

  await testSmtpConnection({
    smtpHost: input.smtpHost,
    smtpPort: input.smtpPort,
    smtpUsername: input.smtpUsername,
    smtpPassword: password,
  });

  const encrypted = encryptSmtpPassword(password);
  const saved = await prisma.emailSettings.upsert({
    where: { tenantId },
    create: {
      tenantId,
      smtpHost: input.smtpHost,
      smtpPort: input.smtpPort,
      smtpUsername: input.smtpUsername,
      smtpPasswordEncrypted: encrypted.encrypted,
      smtpPasswordIv: encrypted.iv,
      smtpPasswordTag: encrypted.tag,
      encryptionKeyVersion: EMAIL_ENCRYPTION_VERSION,
      companyName: input.companyName,
      companyEmail: input.companyEmail,
      isActive: input.isActive,
    },
    update: {
      smtpHost: input.smtpHost,
      smtpPort: input.smtpPort,
      smtpUsername: input.smtpUsername,
      smtpPasswordEncrypted: encrypted.encrypted,
      smtpPasswordIv: encrypted.iv,
      smtpPasswordTag: encrypted.tag,
      encryptionKeyVersion: EMAIL_ENCRYPTION_VERSION,
      companyName: input.companyName,
      companyEmail: input.companyEmail,
      isActive: input.isActive,
    },
  });
  return getEmailSettingsForRecord(saved);
}

function getEmailSettingsForRecord(settings: {
  smtpHost: string;
  smtpPort: number;
  smtpUsername: string;
  companyName: string;
  companyEmail: string;
  isActive: boolean;
}) {
  return {
    smtpHost: settings.smtpHost,
    smtpPort: settings.smtpPort,
    smtpUsername: settings.smtpUsername,
    smtpPassword: '',
    passwordConfigured: true,
    companyName: settings.companyName,
    companyEmail: settings.companyEmail,
    isActive: settings.isActive,
  };
}

export async function testStoredSmtpConnection(tenantId: string) {
  const settings = await prisma.emailSettings.findUnique({ where: { tenantId } });
  if (!settings) throw new EmailConfigurationError('SMTP settings are not configured.');
  await testSmtpConnection({
    smtpHost: settings.smtpHost,
    smtpPort: settings.smtpPort,
    smtpUsername: settings.smtpUsername,
    smtpPassword: decryptSmtpPassword(settings),
  });
  return { tested: true };
}

export async function queueEmail(input: {
  tenantId: string;
  recipient: string;
  category: EmailCategory;
  referenceId?: string;
  subject: string;
  htmlContent: string;
  templateId?: string;
  idempotencyKey: string;
  maxAttempts?: number;
}) {
  const key = `${input.tenantId}:${input.idempotencyKey}`;
  const existing = await prisma.emailOutbox.findUnique({
    where: { idempotencyKey: key },
  });
  if (existing) return existing;

  const subject = input.subject.replace(/[\r\n]/g, ' ').replace(/<[^>]*>/g, '').trim();
  const htmlContent = sanitizeEmailHtml(input.htmlContent);
  if (!subject || !htmlContent) {
    throw new EmailConfigurationError('The email subject or HTML content is empty.');
  }

  return prisma.$transaction(async (tx) => {
    const duplicate = await tx.emailOutbox.findUnique({ where: { idempotencyKey: key } });
    if (duplicate) return duplicate;

    const log = await tx.emailLog.create({
      data: {
        tenantId: input.tenantId,
        templateId: input.templateId,
        recipient: input.recipient,
        category: input.category,
        referenceId: input.referenceId,
        subject,
        htmlContent,
        status: 'PENDING',
        maxAttempts: input.maxAttempts ?? MAX_ATTEMPTS,
        nextRetryAt: new Date(),
        idempotencyKey: key,
      },
    });
    return tx.emailOutbox.create({
      data: {
        tenantId: input.tenantId,
        logId: log.id,
        templateId: input.templateId,
        recipient: input.recipient,
        category: input.category,
        referenceId: input.referenceId,
        subject,
        htmlContent,
        status: 'PENDING',
        maxAttempts: input.maxAttempts ?? MAX_ATTEMPTS,
        nextAttemptAt: new Date(),
        idempotencyKey: key,
      },
    });
  });
}

export async function queueLeadWelcomeEmail(input: {
  tenantId: string;
  leadId: string;
  leadNumber?: string | null;
  firstName?: string | null;
  lastName: string;
  email: string | null | undefined;
}) {
  if (!input.email) return null;
  const email = z.string().trim().email().safeParse(input.email);
  if (!email.success) return null;

  const [settings, template] = await Promise.all([
    prisma.emailSettings.findUnique({ where: { tenantId: input.tenantId } }),
    prisma.emailTemplate.findFirst({
      where: {
        tenantId: input.tenantId,
        category: 'LEAD_WELCOME',
        isActive: true,
      },
      orderBy: { createdAt: 'asc' },
    }),
  ]);
  if (!settings?.isActive || !template) return null;

  const customerName = [input.firstName, input.lastName].filter(Boolean).join(' ').trim() || 'Customer';
  const rendered = renderEmailTemplate(template.subject, template.htmlContent, {
    customer_name: customerName,
    customer_email: email.data,
    company_name: settings.companyName,
    lead_id: input.leadNumber || input.leadId,
  });
  return queueEmail({
    tenantId: input.tenantId,
    recipient: email.data,
    category: 'LEAD_WELCOME',
    referenceId: input.leadId,
    subject: rendered.subject,
    htmlContent: rendered.html,
    templateId: template.id,
    idempotencyKey: `lead-welcome:${input.leadId}`,
  });
}

export async function manualRetryEmail(tenantId: string, logId: string) {
  const log = await prisma.emailLog.findFirst({
    where: { id: logId, tenantId },
    include: { outbox: true },
  });
  if (!log) return null;
  if (!log.outbox) {
    throw new EmailConfigurationError('This email log has no reusable outbox item.');
  }
  await prisma.$transaction(async (tx) => {
    await tx.emailOutbox.update({
      where: { id: log.outbox!.id, tenantId },
      data: {
        status: 'PENDING',
        nextAttemptAt: new Date(),
        lastError: null,
      },
    });
    await tx.emailLog.update({
      where: { id: log.id, tenantId },
      data: {
        status: 'PENDING',
        nextRetryAt: new Date(),
        lastError: null,
      },
    });
  });
  return prisma.emailLog.findFirst({
    where: { id: logId, tenantId },
    include: { outbox: true, template: true },
  });
}

export async function sendManualEmail(input: {
  tenantId: string;
  recipient: string;
  templateId?: string;
  category: EmailCategory;
  subject?: string;
  htmlContent?: string;
  referenceId?: string;
  variables?: Record<string, string | number | boolean>;
}) {
  let subject = input.subject;
  let html = input.htmlContent;
  let templateId = input.templateId;
  if (templateId) {
    const template = await prisma.emailTemplate.findFirst({
      where: { id: templateId, tenantId: input.tenantId, isActive: true },
    });
    if (!template) throw new EmailConfigurationError('The selected email template is unavailable.');
    subject = subject || template.subject;
    html = html || template.htmlContent;
  }
  if (!subject || !html) {
    throw new EmailConfigurationError('Subject and HTML content are required.');
  }
  const settings = await prisma.emailSettings.findUnique({ where: { tenantId: input.tenantId } });
  const variables = {
    company_name: settings?.companyName || '',
    customer_email: input.recipient,
    customer_name: '',
    lead_id: input.referenceId || '',
    ...(input.variables || {}),
  };
  const rendered = renderEmailTemplate(subject, html, variables);
  const idempotencyKey = `manual:${input.referenceId || 'none'}:${input.recipient}:${Date.now()}`;
  return queueEmail({
    tenantId: input.tenantId,
    recipient: input.recipient,
    category: input.category,
    referenceId: input.referenceId,
    subject: rendered.subject,
    htmlContent: rendered.html,
    templateId,
    idempotencyKey,
  });
}

export async function getEmailDashboard(tenantId: string) {
  const [total, sent, failed, pending, leadWelcome, bookingConfirmation, recent] = await Promise.all([
    prisma.emailLog.count({ where: { tenantId } }),
    prisma.emailLog.count({ where: { tenantId, status: 'SENT' } }),
    prisma.emailLog.count({ where: { tenantId, status: 'FAILED' } }),
    prisma.emailLog.count({ where: { tenantId, status: { in: ['PENDING', 'RETRYING'] } } }),
    prisma.emailLog.count({ where: { tenantId, category: 'LEAD_WELCOME' } }),
    prisma.emailLog.count({ where: { tenantId, category: 'BOOKING_CONFIRMATION' } }),
    prisma.emailLog.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: { template: { select: { id: true, name: true, category: true } }, outbox: { select: { id: true } } },
    }),
  ]);
  return {
    total,
    sent,
    failed,
    pending,
    leadWelcome,
    bookingConfirmation,
    recent,
  };
}

function backoffDelay(attempts: number) {
  return Math.min(60 * 60 * 1000, 30_000 * (2 ** Math.max(0, attempts - 1)));
}

export async function processEmailOutboxBatch(limit = 50) {
  const now = new Date();
  const items = await prisma.emailOutbox.findMany({
    where: {
      status: 'PENDING',
      nextAttemptAt: { lte: now },
    },
    take: Math.min(250, Math.max(1, limit)),
    orderBy: [{ nextAttemptAt: 'asc' }, { createdAt: 'asc' }],
  });

  let sent = 0;
  let failed = 0;
  for (const item of items) {
    try {
      const settings = await prisma.emailSettings.findUnique({ where: { tenantId: item.tenantId } });
      if (!settings?.isActive) throw new EmailConfigurationError('Tenant SMTP settings are not configured or inactive.');

      const transport = nodemailer.createTransport({
        host: settings.smtpHost,
        port: settings.smtpPort,
        secure: settings.smtpPort === 465,
        auth: {
          user: settings.smtpUsername,
          pass: decryptSmtpPassword(settings),
        },
      });
      let info: nodemailer.SentMessageInfo;
      try {
        info = await transport.sendMail({
          from: {
            name: settings.companyName,
            address: settings.companyEmail,
          },
          to: item.recipient,
          subject: item.subject,
          html: item.htmlContent,
        });
      } finally {
        transport.close();
      }

      await prisma.$transaction(async (tx) => {
        await tx.emailOutbox.update({
          where: { id: item.id },
          data: {
            status: 'SENT',
            attempts: item.attempts + 1,
            messageId: info.messageId || null,
            lastError: null,
          },
        });
        await tx.emailLog.update({
          where: { id: item.logId, tenantId: item.tenantId },
          data: {
            status: 'SENT',
            attempts: item.attempts + 1,
            messageId: info.messageId || null,
            lastError: null,
            nextRetryAt: null,
          },
        });
      });
      sent += 1;
    } catch (error) {
      const attempts = item.attempts + 1;
      const isMaxAttempts = attempts >= item.maxAttempts;
      const outboxStatus: EmailDeliveryStatus = isMaxAttempts ? 'FAILED' : 'PENDING';
      const logStatus: EmailDeliveryStatus = isMaxAttempts ? 'FAILED' : 'RETRYING';
      const message = error instanceof Error ? error.message : 'Email delivery failed';
      const nextAttemptAt = isMaxAttempts ? item.nextAttemptAt : new Date(Date.now() + backoffDelay(attempts));
      await prisma.$transaction(async (tx) => {
        await tx.emailOutbox.update({
          where: { id: item.id },
          data: {
            status: outboxStatus,
            attempts,
            lastError: message.slice(0, 4000),
            nextAttemptAt,
          },
        });
        await tx.emailLog.update({
          where: { id: item.logId, tenantId: item.tenantId },
          data: {
            status: logStatus,
            attempts,
            lastError: message.slice(0, 4000),
            nextRetryAt: isMaxAttempts ? null : nextAttemptAt,
          },
        });
      });
      failed += 1;
    }
  }
  return { processed: items.length, sent, failed };
}
