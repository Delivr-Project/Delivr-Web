/// <reference types="bun-types/test.d.ts" />
import { describe, test, expect } from 'bun:test';
import { MailboxDisplayUtils } from '../app/utils/mailboxDisplay.ts';
import type { Mailbox } from '../app/utils/types.ts';

const mailbox = (path: string, specialUse?: string) => ({ path, delimiter: '/', specialUse }) as Mailbox;

describe('MailboxDisplayUtils.folderKind', () => {

    test('uses the special-use mapping first', () => {
        const mapping = { spam: { path: 'Bulk' }, trash: { path: 'Bin' } };
        expect(MailboxDisplayUtils.folderKind('Bulk', mailbox('Bulk'), mapping)).toBe('spam');
        expect(MailboxDisplayUtils.folderKind('bin', undefined, mapping)).toBe('trash');
    });

    test('prefers an exact path match over a case-insensitive one', () => {
        const mapping = { archive: { path: 'trash' }, trash: { path: 'Trash' } };
        expect(MailboxDisplayUtils.folderKind('Trash', undefined, mapping)).toBe('trash');
        expect(MailboxDisplayUtils.folderKind('trash', undefined, mapping)).toBe('archive');
    });

    test('falls back to the mailbox flag', () => {
        expect(MailboxDisplayUtils.folderKind('Junk-E-Mail', mailbox('Junk-E-Mail', '\\Junk'), null)).toBe('spam');
        expect(MailboxDisplayUtils.folderKind('Gesendet', mailbox('Gesendet', '\\Sent'), null)).toBe('sent');
    });

    test('falls back to common names', () => {
        expect(MailboxDisplayUtils.folderKind('INBOX', undefined, null)).toBe('inbox');
        expect(MailboxDisplayUtils.folderKind('Deleted Items', undefined, null)).toBe('trash');
        expect(MailboxDisplayUtils.folderKind('Junk', undefined, null)).toBe('spam');
    });

    test('ignores a name when that kind is mapped to another folder', () => {
        const mapping = { trash: { path: 'Bin' } };
        expect(MailboxDisplayUtils.folderKind('Trash', mailbox('Trash'), mapping)).toBe('other');
    });

    test('treats every other folder as other', () => {
        expect(MailboxDisplayUtils.folderKind('Projects/2026', mailbox('Projects/2026'), {})).toBe('other');
    });

});
