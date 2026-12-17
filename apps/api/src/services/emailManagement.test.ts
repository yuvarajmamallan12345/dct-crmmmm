import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  emailSettingsFindUnique: vi.fn(),
  emailTemplateFindFirst: vi.fn(),
  emailOutboxFindUnique: vi.fn(),
  emailOutboxCreate: vi.fn(),
  emailLogCreate: vi.fn(),
  emailOutboxFindMany: vi.fn(),
  emailOutboxUpdate: vi.fn(),
  emailLogUpdate: vi.fn(),
  emailLogFindFirst: vi.fn(),
  transaction: vi.fn(),
  transportVerify: vi.fn(),
  transportSendMail: vi.fn(),
  transportClose: vi.fn(),
}));

vi.mock('@dct-crm/db', () => ({
  prisma: {
    emailSettings: {
      findUnique: mocks.emailSettingsFindUnique,
    },
    emailTemplate: {
      findFirst: mocks.emailTemplateFindFirst,
    },
    emailOutbox: {
      findUnique: mocks.emailOutboxFindUnique,
      create: mocks.emailOutboxCreate,
      findMany: mocks.emailOutboxFindMany,
      update: mocks.emailOutboxUpdate,
    },
    emailLog: {
      create: mocks.emailLogCreate,
      update: mocks.emailLogUpdate,
      findFirst: mocks.emailLogFindFirst,
    },
    $transaction: mocks.transaction,
  },
}));

vi.mock('nodemailer', () => ({
  createTransport: vi.fn(() => ({
    verify: mocks.transportVerify,
    sendMail: mocks.transportSendMail,
    close: mocks.transportClose,
  })),
}));

import {
  decryptSmtpPassword,
  encryptSmtpPassword,
  manualRetryEmail,
  processEmailOutboxBatch,
  queueEmail,
  queueLeadWelcomeEmail,
  renderEmailTemplate,
  sanitizeEmailHtml,
} from './emailManagement';

beforeEach(() => {
  vi.clearAllMocks();
  process.env.API_KEY_ENCRYPTION_SECRET = Buffer.alloc(32, 7).toString('base64');
});

describe('email management', () => {
  it('queues a lead welcome email only when settings and active template exist', async () => {
    mocks.emailSettingsFindUnique.mockResolvedValue({
      isActive: true,
      companyName: 'DCT',
    });
    mocks.emailTemplateFindFirst.mockResolvedValue({
      id: 'template-1',
      subject: 'Welcome {{customer_name}}',
      htmlContent: '<p>Hello {{customer_name}} from {{company_name}}</p>',
    });
    mocks.emailOutboxFindUnique.mockResolvedValue(null);
    mocks.transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => callback({
      emailOutbox: { findUnique: mocks.emailOutboxFindUnique, create: mocks.emailOutboxCreate },
      emailLog: { create: mocks.emailLogCreate },
    }));
    mocks.emailLogCreate.mockResolvedValue({ id: 'log-1' });
    mocks.emailOutboxCreate.mockResolvedValue({ id: 'outbox-1' });

    const result = await queueLeadWelcomeEmail({
      tenantId: 'tenant-1',
      leadId: 'lead-1',
      leadNumber: 'LN-1',
      firstName: 'Jane',
      lastName: 'Doe',
      email: 'jane@example.com',
    });

    expect(result).toEqual({ id: 'outbox-1' });
    expect(mocks.emailLogCreate).toHaveBeenCalledOnce();
  });

  it('does not queue welcome email for missing settings or template', async () => {
    mocks.emailSettingsFindUnique.mockResolvedValue(null);
    await expect(queueLeadWelcomeEmail({
      tenantId: 'tenant-1',
      leadId: 'lead-1',
      lastName: 'Doe',
      email: 'jane@example.com',
    })).resolves.toBeNull();
    expect(mocks.emailLogCreate).not.toHaveBeenCalled();
    expect(mocks.emailOutboxCreate).not.toHaveBeenCalled();
  });

  it('returns an existing outbox item instead of creating duplicates', async () => {
    mocks.emailOutboxFindUnique.mockResolvedValue({ id: 'existing-outbox' });
    await expect(queueEmail({
      tenantId: 'tenant-1',
      recipient: 'customer@example.com',
      category: 'GENERAL',
      subject: 'Test',
      htmlContent: '<p>Test</p>',
      idempotencyKey: 'shared-key',
    })).resolves.toEqual({ id: 'existing-outbox' });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('encrypts SMTP passwords and decrypts only with the same key', () => {
    const encrypted = encryptSmtpPassword('test-only-password');
    expect(encrypted.encrypted).not.toContain('test-only-password');
    expect(decryptSmtpPassword({
      smtpPasswordEncrypted: encrypted.encrypted,
      smtpPasswordIv: encrypted.iv,
      smtpPasswordTag: encrypted.tag,
      encryptionKeyVersion: 1,
    })).toBe('test-only-password');
  });

  it('renders only allowed placeholders and sanitizes unsafe HTML', () => {
    const rendered = renderEmailTemplate(
      'Hello {{customer_name}}',
      '<p>Hello {{customer_name}}</p><script>alert(1)</script><div onclick="bad()">Text {{unknown}}</div>',
      { customer_name: 'Jane', customer_email: 'jane@example.com', company_name: 'DCT', lead_id: 'LN-1' },
    );
    expect(rendered.subject).toBe('Hello Jane');
    expect(rendered.html).not.toContain('<script');
    expect(rendered.html).not.toContain('onclick');
    expect(rendered.html).not.toContain('{{unknown}}');
  });

  it('removes unsafe HTML tags and protocols', () => {
    const html = sanitizeEmailHtml('<img src="javascript:alert(1)"><iframe src="https://bad.example"></iframe><b>Safe</b>');
    expect(html).not.toContain('javascript');
    expect(html).not.toContain('<iframe');
    expect(html).toContain('<b>Safe</b>');
  });

  it('marks a successfully delivered outbox item SENT and closes transport', async () => {
    const encrypted = encryptSmtpPassword('password');
    mocks.emailOutboxFindMany.mockResolvedValue([{
      id: 'outbox-1',
      tenantId: 'tenant-1',
      logId: 'log-1',
      recipient: 'jane@example.com',
      subject: 'Welcome',
      htmlContent: '<p>Welcome</p>',
      attempts: 0,
      maxAttempts: 5,
      nextAttemptAt: new Date(),
    }]);
    mocks.emailSettingsFindUnique.mockResolvedValue({
      isActive: true,
      smtpHost: 'smtp.example.com',
      smtpPort: 587,
      smtpUsername: 'user',
      smtpPasswordEncrypted: encrypted.encrypted,
      smtpPasswordIv: encrypted.iv,
      smtpPasswordTag: encrypted.tag,
      encryptionKeyVersion: 1,
      companyName: 'DCT',
      companyEmail: 'no-reply@example.com',
    });
    mocks.transportSendMail.mockResolvedValue({ messageId: 'message-123' });
    mocks.transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => callback({
      emailOutbox: { update: mocks.emailOutboxUpdate },
      emailLog: { update: mocks.emailLogUpdate },
    }));

    await expect(processEmailOutboxBatch(10)).resolves.toMatchObject({ processed: 1, sent: 1, failed: 0 });
    expect(mocks.transportClose).toHaveBeenCalled();
  });

  it('schedules a failed delivery for retry and marks maximum attempts FAILED', async () => {
    mocks.emailOutboxFindMany.mockResolvedValueOnce([{
      id: 'outbox-1',
      tenantId: 'tenant-1',
      logId: 'log-1',
      recipient: 'jane@example.com',
      subject: 'Welcome',
      htmlContent: '<p>Welcome</p>',
      attempts: 0,
      maxAttempts: 5,
      nextAttemptAt: new Date(),
    }]);
    mocks.emailSettingsFindUnique.mockResolvedValue({ isActive: false });
    mocks.transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => callback({
      emailOutbox: { update: mocks.emailOutboxUpdate },
      emailLog: { update: mocks.emailLogUpdate },
    }));

    await processEmailOutboxBatch(10);
    expect(mocks.emailOutboxUpdate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'PENDING', attempts: 1 }),
    }));
    expect(mocks.emailLogUpdate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'RETRYING', attempts: 1 }),
    }));

    mocks.emailOutboxFindMany.mockResolvedValueOnce([{
      id: 'outbox-1',
      tenantId: 'tenant-1',
      logId: 'log-1',
      recipient: 'jane@example.com',
      subject: 'Welcome',
      htmlContent: '<p>Welcome</p>',
      attempts: 4,
      maxAttempts: 5,
      nextAttemptAt: new Date(),
    }]);
    mocks.emailSettingsFindUnique.mockResolvedValue({ isActive: false });
    mocks.transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => callback({
      emailOutbox: { update: mocks.emailOutboxUpdate },
      emailLog: { update: mocks.emailLogUpdate },
    }));

    await processEmailOutboxBatch(10);
    expect(mocks.emailOutboxUpdate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'FAILED', attempts: 5 }),
    }));
  });

  it('requeues only the tenant log and reuses its existing outbox item', async () => {
    mocks.emailLogFindFirst
      .mockResolvedValueOnce({ id: 'log-1', tenantId: 'tenant-1', outbox: { id: 'outbox-1' } })
      .mockResolvedValueOnce({ id: 'log-1', tenantId: 'tenant-1', outbox: { id: 'outbox-1' }, template: null });
    mocks.transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => callback({
      emailOutbox: { update: mocks.emailOutboxUpdate },
      emailLog: { update: mocks.emailLogUpdate },
    }));

    const result = await manualRetryEmail('tenant-1', 'log-1');
    expect(result?.id).toBe('log-1');
    expect(mocks.emailOutboxUpdate).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'outbox-1', tenantId: 'tenant-1' },
      data: expect.objectContaining({ status: 'PENDING' }),
    }));
  });

  it('does not retry a log belonging to another tenant', async () => {
    mocks.emailLogFindFirst.mockResolvedValue(null);
    await expect(manualRetryEmail('tenant-1', 'log-from-tenant-2')).resolves.toBeNull();
  });
});
