/// <reference types="bun-types/test.d.ts" />
import { describe, test, expect } from 'bun:test';
import { MailSearchFolders } from '../app/utils/mail/mailSearchFolders.ts';
import type { Mailbox } from '../app/utils/types.ts';

const mailbox = (path: string, specialUse?: string, delimiter = '/') =>
    ({ path, name: path.split(delimiter).pop(), delimiter, specialUse }) as Mailbox;

const inbox = mailbox('INBOX', '\\Inbox');
const junk = mailbox('Junk', '\\Junk');
const trash = mailbox('Deleted Items', '\\Trash');
const notes = mailbox('Team Notes');
const finance = mailbox('Finance/2026');
const projects = mailbox('Projects/2026');
const mailboxes = [inbox, junk, trash, notes, finance, projects];
const folders = new MailSearchFolders(mailboxes);

describe('MailSearchFolders', () => {

    test('leaves out folders the API or the query cannot name', () => {
        const odd = [mailbox('Clients/Smith, Bob'), mailbox('12" Vinyl'), mailbox('Old ')];
        expect(new MailSearchFolders([inbox, ...odd]).mailboxes).toEqual([inbox]);
    });

});

describe('MailSearchFolders.resolve', () => {

    test('finds a folder by its path or the name the sidebar shows, in any case', () => {
        for (const name of ['INBOX', 'inbox', 'Inbox']) expect(folders.resolve(name)).toEqual([inbox]);
        for (const name of ['Spam', 'junk']) expect(folders.resolve(name)).toEqual([junk]);
        for (const name of ['trash', 'deleted items']) expect(folders.resolve(name)).toEqual([trash]);
        expect(folders.resolve('projects/2026')).toEqual([projects]);
    });

    test('means every folder that shares the name', () => {
        expect(folders.resolve('2026')).toEqual([finance, projects]);
    });

    test('prefers an exact path over a shown name', () => {
        const spam = mailbox('Spam');
        expect(new MailSearchFolders([junk, spam]).resolve('Spam')).toEqual([spam]);
    });

    test('finds nothing for a wrong or incomplete name', () => {
        for (const name of ['', 'Inb', 'Projects', 'nope']) expect(folders.resolve(name)).toEqual([]);
    });

});

describe('MailSearchFolders.nameOf', () => {

    test('is the name the sidebar shows', () => {
        expect(folders.nameOf(inbox)).toBe('Inbox');
        expect(folders.nameOf(junk)).toBe('Spam');
        const sent = mailbox('INBOX.Sent', '\\Sent', '.');
        expect(new MailSearchFolders([inbox, sent]).nameOf(sent)).toBe('Sent');
    });

    test('is the path when another folder answers to that name', () => {
        expect(folders.nameOf(projects)).toBe('Projects/2026');
        expect(new MailSearchFolders([junk, mailbox('Spam')]).nameOf(junk)).toBe('Junk');
    });

    test('leads back to the folder it was made for', () => {
        const tricky = new MailSearchFolders([
            ...mailboxes, mailbox('Spam'), mailbox('trash'), mailbox("Bob's"), mailbox("'quoted'"), mailbox('Old/Inbox'),
        ]);
        for (const mb of tricky.mailboxes) {
            const { names, rest } = MailSearchFolders.extract(MailSearchFolders.format(tricky.nameOf(mb)));
            expect(rest).toBe('');
            expect(names).toHaveLength(1);
            expect(tricky.resolve(names[0]!)).toEqual([mb]);
        }
    });

});

describe('MailSearchFolders.suggest', () => {

    test('matches the beginning of the shown name, the real name or the path', () => {
        expect(folders.suggest('sp')).toEqual([junk]);
        expect(folders.suggest('Del')).toEqual([trash]);
        expect(folders.suggest('20')).toEqual([finance, projects]);
        expect(folders.suggest('proj')).toEqual([projects]);
    });

    test('offers every folder before anything is typed', () => {
        expect(folders.suggest('')).toEqual(mailboxes);
    });

});

describe('MailSearchFolders.unfinishedFilter', () => {

    const withPrefix = new MailSearchFolders([...mailboxes, mailbox('Inbox Archive')]);

    test('is the name being typed, spaces included', () => {
        expect(folders.unfinishedFilter('invoice in:te')).toBe('in:te');
        expect(folders.unfinishedFilter('invoice in:team no')).toBe('in:team no');
        expect(folders.unfinishedFilter('in:"Team N')).toBe('in:"Team N');
        expect(withPrefix.unfinishedFilter('in:"inbox a')).toBe('in:"inbox a');
    });

    test('ends where the search text starts', () => {
        for (const text of ['in:Inbox ', 'in:Inbox invoice', 'in:"Team Notes" ', 'in:nope', 'in: team', 'login:te', 'team', '']) {
            expect(folders.unfinishedFilter(text)).toBe('');
        }
        // Even if another folder's name goes on after "Inbox"
        for (const text of ['in:Inbox ', 'in:Inbox a']) expect(withPrefix.unfinishedFilter(text)).toBe('');
    });

});

describe('MailSearchFolders.extract', () => {

    test('takes the filters out and keeps the rest of the query', () => {
        expect(MailSearchFolders.extract('in:Inbox invoice')).toEqual({ names: ['Inbox'], rest: 'invoice' });
        expect(MailSearchFolders.extract('invoice IN:"Team Notes" is:unread')).toEqual({ names: ['Team Notes'], rest: 'invoice is:unread' });
        expect(MailSearchFolders.extract("in:'Team Notes' in:Sent")).toEqual({ names: ['Team Notes', 'Sent'], rest: '' });
        expect(MailSearchFolders.extract('invoice')).toEqual({ names: [], rest: 'invoice' });
    });

    test('only counts `in:` at the start of a word', () => {
        expect(MailSearchFolders.extract('login:foo sign-in:bar')).toEqual({ names: [], rest: 'login:foo sign-in:bar' });
    });

    test('keeps a filter that is still being typed out of the search text', () => {
        expect(MailSearchFolders.extract('in:')).toEqual({ names: [''], rest: '' });
        expect(MailSearchFolders.extract('invoice in:"Team No')).toEqual({ names: ['Team No'], rest: 'invoice' });
    });

});
