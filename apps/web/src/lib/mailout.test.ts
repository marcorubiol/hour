import { describe, expect, test } from 'vitest';
import * as v from 'valibot';
import {
  MailoutCreateSchema,
  MailoutUpdateSchema,
  resolveReplyAccount,
  type MailoutReplyAccount,
} from './mailout';

const WS_ACC: MailoutReplyAccount = {
  id: '11111111-1111-4111-8111-111111111111',
  address: 'info@company.test',
  scope: 'workspace',
};
const PERSONAL_ACC: MailoutReplyAccount = {
  id: '22222222-2222-4222-8222-222222222222',
  address: 'marco@company.test',
  scope: 'personal',
};

describe('resolveReplyAccount', () => {
  test('prefers the explicitly chosen active mailbox', () => {
    expect(resolveReplyAccount([WS_ACC, PERSONAL_ACC], PERSONAL_ACC.id)).toEqual(PERSONAL_ACC);
    expect(resolveReplyAccount([PERSONAL_ACC, WS_ACC], WS_ACC.id)).toEqual(WS_ACC);
  });

  test('falls back to the shared workspace mailbox when none is chosen or the chosen one is gone', () => {
    expect(resolveReplyAccount([PERSONAL_ACC, WS_ACC], null)).toEqual(WS_ACC);
    expect(resolveReplyAccount([PERSONAL_ACC, WS_ACC], '99999999-9999-4999-8999-999999999999')).toEqual(WS_ACC);
  });

  test('falls back to the first personal mailbox when no shared mailbox exists, or null when empty', () => {
    expect(resolveReplyAccount([PERSONAL_ACC], null)).toEqual(PERSONAL_ACC);
    expect(resolveReplyAccount([], PERSONAL_ACC.id)).toBeNull();
  });
});

describe('MailoutUpdateSchema (reply_to_mail_account_id)', () => {
  const base = {
    subject: 'Hola',
    body: 'Cuerpo',
    language: 'es',
    mail_domain_id: null,
    from_local_part: 'difusion',
    from_name: 'Compañía',
  };

  test('accepts UUID, null, or omitted reply_to_mail_account_id', () => {
    expect(v.safeParse(MailoutUpdateSchema, base).success).toBe(true);
    expect(v.safeParse(MailoutUpdateSchema, { ...base, reply_to_mail_account_id: null }).success).toBe(true);
    expect(v.safeParse(MailoutUpdateSchema, { ...base, reply_to_mail_account_id: PERSONAL_ACC.id }).success).toBe(true);
  });

  test('rejects non-UUID reply_to_mail_account_id', () => {
    expect(v.safeParse(MailoutUpdateSchema, { ...base, reply_to_mail_account_id: 'not-a-uuid' }).success).toBe(false);
  });
});

describe('MailoutCreateSchema (line_id)', () => {
  const base = {
    project_id: '11111111-1111-4111-8111-111111111111',
    conversation_ids: ['22222222-2222-4222-8222-222222222222'],
  };

  test('accepts omitted, null, or UUID line_id', () => {
    expect(v.safeParse(MailoutCreateSchema, base).success).toBe(true);
    expect(v.safeParse(MailoutCreateSchema, { ...base, line_id: null }).success).toBe(true);
    expect(v.safeParse(MailoutCreateSchema, { ...base, line_id: '33333333-3333-4333-8333-333333333333' }).success).toBe(true);
  });

  test('rejects invalid line_id', () => {
    expect(v.safeParse(MailoutCreateSchema, { ...base, line_id: 'bad' }).success).toBe(false);
  });
});
