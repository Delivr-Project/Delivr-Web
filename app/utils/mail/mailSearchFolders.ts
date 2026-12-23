import { MailboxDisplayUtils } from '../mailboxDisplay';
import type { Mailbox } from '../types';

/**
 * The mail search's `in:` filter for one account: which folders a typed name
 * means, and how a folder is written in the query. Folders go by the name the
 * sidebar shows (`in:Spam`), or by their path where that name isn't unique
 * (`in:Projects/2026`).
 */
export class MailSearchFolders {

    /**
     * The folders `in:` can be used with. The query puts names in double quotes,
     * and the API takes a comma-separated list of paths, which it trims. A path
     * that doesn't survive this would find nothing.
     */
    public readonly mailboxes: Mailbox[];

    /**
     * The folders that answer to a (lowercase) name: a folder's path, the name
     * the sidebar shows and its real name. Indexed because accounts can have
     * hundreds of folders, and each one's name is checked against all others.
     */
    private readonly byName = new Map<string, Set<Mailbox>>();

    constructor(mailboxes: readonly Mailbox[]) {
        this.mailboxes = mailboxes.filter(({ path }) => !/[,"]/.test(path) && path === path.trim());

        for (const mailbox of this.mailboxes) {
            for (const name of [mailbox.path, MailboxDisplayUtils.displayName(mailbox), MailboxDisplayUtils.leafName(mailbox)]) {
                const key = name.toLowerCase();
                this.byName.set(key, (this.byName.get(key) ?? new Set()).add(mailbox));
            }
        }
    }

    /**
     * The folders `name` means, none if there is no such folder. An exact path
     * wins; otherwise case is ignored, and a name several folders share means
     * all of them.
     */
    public resolve(name: string): Mailbox[] {
        const found = [...this.byName.get(name.toLowerCase()) ?? []];
        const exact = found.filter(mailbox => mailbox.path === name);
        return exact.length > 0 ? exact : found;
    }

    /** What to call a folder in the query, so that it {@link resolve}s to just that folder. */
    public nameOf(mailbox: Mailbox): string {
        const name = MailboxDisplayUtils.displayName(mailbox);
        const meant = this.resolve(name);
        return meant.length === 1 && meant[0]!.path === mailbox.path ? name : mailbox.path;
    }

    /** The folders to suggest for the beginning of a name, in their usual order. */
    public suggest(typed: string): Mailbox[] {
        const matching = new Set<Mailbox>();
        for (const [name, mailboxes] of this.byName) {
            if (name.startsWith(typed.toLowerCase())) mailboxes.forEach(mailbox => matching.add(mailbox));
        }
        return this.mailboxes.filter(mailbox => matching.has(mailbox));
    }

    /**
     * The `in:` filter at the end of `text` whose name is still being typed, or
     * an empty string. The name can have spaces while a folder goes on like that
     * (`in:team no`). Without a quote, the first word must not be a folder of its
     * own: what follows `in:Inbox` is what to search for.
     */
    public unfinishedFilter(text: string): string {
        const [, filter = '', quote, name = ''] = text.match(/(?:^|\s)(in:(["']?)([^"':]*))$/i) ?? [];
        const isName = quote || this.resolve(name.split(/\s/)[0]!).length === 0;
        return isName && this.suggest(name).length > 0 ? filter : '';
    }

    /** The filter for a folder name, quoted where needed: `in:Sent`, `in:"Team Notes"`. */
    public static format(name: string): string {
        return /[\s']/.test(name) ? `in:"${name}"` : `in:${name}`;
    }

    /**
     * Take the `in:` filters out of a query. A name is empty while only `in:` has
     * been typed, and a quote that isn't closed yet reaches to the end.
     */
    public static extract(query: string): { names: string[]; rest: string } {
        const names: string[] = [];
        const rest = query.replace(
            /(?:^|\s)in:(?:"([^"]*)(?:"|$)|'([^']*)(?:'|$)|(\S*))/gi,
            (_, double?: string, single?: string, bare?: string) => {
                names.push(double ?? single ?? bare ?? '');
                return '';
            },
        );
        return { names, rest: rest.trim() };
    }

}
