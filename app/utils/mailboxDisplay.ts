import type { NavigationMenuItem } from '@nuxt/ui';
import type { Mailbox } from '~/utils/types';

/**
 * Helpers for turning the flat mailbox list returned by the API into a nested
 * sidebar tree, plus lossless conversion between IMAP paths and URL segments.
 *
 * IMAP hierarchy delimiters vary per server ("/" for many, "." for Dovecot
 * style), so nothing here assumes "/". The real `mailbox.delimiter` is always
 * used, and folder names that themselves contain a "/" survive round-tripping
 * because each path segment is encoded individually.
 */


export class MailboxDisplayUtils {

    public static isInbox(mb: Mailbox): boolean {
        return mb.specialUse?.replace(/^\\/, '').toLowerCase() === 'inbox'
            || mb.path.toLowerCase() === 'inbox';
    }

    /** The leaf display name for a mailbox (last path segment / real folder name). */
    public static leafName(mb: Mailbox): string {
        if (mb.name) return mb.name;
        const parts = mb.path.split(mb.delimiter);
        return parts[parts.length - 1] || mb.path;
    }

    /**
     * The canonical, human-friendly label for a special-use folder (e.g. a folder
     * the backend resolved to `\Junk` is shown as "Spam" regardless of its real
     * name). Returns null for ordinary folders.
     */
    public static specialUseLabel(specialUse: string | undefined): string | null {
        switch (specialUse?.replace(/^\\/, '').toLowerCase()) {
            case 'inbox': return 'Inbox';
            case 'sent': return 'Sent';
            case 'drafts': return 'Drafts';
            case 'junk': return 'Spam';
            case 'trash': return 'Trash';
            case 'archive': return 'Archive';
            default: return null;
        }
    }

    /**
     * The name to show a user for a mailbox: the canonical special-use label when
     * the folder is a special folder, otherwise its real leaf name.
     */
    public static displayName(mb: Mailbox): string {
        return this.specialUseLabel(mb.specialUse) ?? this.leafName(mb);
    }

    /**
     * Convert an IMAP path into a single URL path segment. Splits on the
     * mailbox's own delimiter, percent-encodes each folder name, and joins them
     * back with the real delimiter. If the delimiter is "/" it is encoded so
     * Nuxt's [folderPath] param captures the entire path as one segment. This
     * preserves the original delimiter in the URL (e.g. "INBOX.Job" for a
     * dot-delimited server, "INBOX%2FJob" for a slash-delimited one).
     */
    public static pathToUrlSegment(path: string, delimiter: string): string {
        const segments = delimiter ? path.split(delimiter) : [path];
        const joined = segments.map(encodeURIComponent).join(delimiter);
        return delimiter === '/' ? encodeURIComponent(joined) : joined;
    }

    /** Full router path for a mailbox folder. */
    public static folderUrl(accountId: number, mb: Mailbox): string {
        return `/mail/${accountId}/folder/${this.pathToUrlSegment(mb.path, mb.delimiter)}`;
    }

    /**
     * Decode a single dynamic route segment that was produced by
     * {@link pathToUrlSegment}. The outer layer is decoded first, then each
     * folder name; the result is split on every supported IMAP delimiter so the
     * caller can try matching against the real mailbox list.
     */
    public static parseFolderParam(param: string | string[] | undefined): string[] {
        const raw = Array.isArray(param) ? param[0] : param;
        if (!raw) return [];
        try {
            const decoded = decodeURIComponent(raw);
            return decoded
                .split(/[\/\\.]/)
                .map((s) => {
                    try { return decodeURIComponent(s); } catch { return s; }
                })
                .filter((s) => s.length > 0);
        } catch {
            return raw.split(/[\/\\.]/).filter((s) => s.length > 0);
        }
    }

    public static normalizeFolderParam(param: unknown): string[] {
        const raw = Array.isArray(param) ? param : [param];
        return raw
            .filter((s): s is string | number => s !== undefined && s !== null)
            .map((s) => {
                const str = String(s);
                try { return decodeURIComponent(str); } catch { return str; }
            })
            .filter((s) => s.length > 0);
    }

    /**
     * Resolve the mailbox a set of URL segments points at. Matches against each
     * mailbox's own delimiter-split path (so it works for any delimiter), with an
     * "inbox" alias and a case-insensitive fallback.
     */
    public static findMailboxByUrlSegments(mailboxes: Mailbox[], segments: string[]): Mailbox | undefined {
        if (segments.length === 0) return undefined;

        const exact = mailboxes.find((mb) => {
            const mbSegs = mb.path.split(mb.delimiter);
            return mbSegs.length === segments.length && mbSegs.every((s, i) => s === segments[i]);
        });
        if (exact) return exact;

        if (segments.length === 1 && segments[0]!.toLowerCase() === 'inbox') {
            const inbox = mailboxes.find(this.isInbox);
            if (inbox) return inbox;
        }

        return mailboxes.find((mb) => {
            const mbSegs = mb.path.split(mb.delimiter);
            return mbSegs.length === segments.length && mbSegs.every((s, i) => s.toLowerCase() === segments[i]!.toLowerCase());
        });
    }

    /**
     * Breadcrumb trail for a mailbox, built from its full real path. Each level
     * that corresponds to an existing mailbox gets a link; non-selectable
     * intermediate levels are shown as plain labels.
     */
    public static crumbs(mb: Mailbox, mailboxes: Mailbox[], accountId: number): MailboxDisplayUtils.Crumb[] {
        const parts = mb.path.split(mb.delimiter);
        const items: MailboxDisplayUtils.Crumb[] = [];
        let accum = '';
        for (let i = 0; i < parts.length; i++) {
            accum = i === 0 ? parts[i]! : accum + mb.delimiter + parts[i];
            const found = mailboxes.find((m) => m.path === accum);
            items.push({
                label: found ? this.displayName(found) : parts[i]!,
                to: found ? this.folderUrl(accountId, found) : undefined,
            });
        }
        return items;
    }

    public static rollupUnseen(node: MailboxTreeNode): number {
        let total = node.mailbox?.status.unseen ?? 0;
        for (const child of node.children) total += this.rollupUnseen(child);
        node.unseenTotal = total;
        return total;
    }

    /**
     * Build a nested folder tree from the flat mailbox list, preserving API order.
     *
     * The Inbox is excluded (it is pinned separately in the sidebar). Folders
     * nested under INBOX (e.g. "INBOX.Sent" on "."-delimited servers) have that
     * prefix stripped for display so they present as top-level siblings of Inbox,
     * matching how mail clients conventionally show them — while navigation still
     * uses each mailbox's real path. Intermediate levels with no selectable
     * mailbox become non-navigable group headers.
     */
    public static buildMailboxTree(mailboxes: Mailbox[], options?: { nestUnderInbox?: boolean }): MailboxTreeNode[] {
        // When nesting is on, the Inbox is a real tree node whose sub-mailboxes
        // (e.g. "INBOX.Sent") hang off it. When off (the default), the Inbox is
        // excluded here — it is pinned separately — and INBOX-prefixed folders
        // have that prefix stripped so they present as top-level siblings.
        const nestUnderInbox = options?.nestUnderInbox ?? false;

        const inbox = mailboxes.find(MailboxDisplayUtils.isInbox);
        const defaultDelimiter = inbox?.delimiter || mailboxes[0]?.delimiter || '/';
        const inboxDelimiter = inbox?.delimiter || defaultDelimiter;
        const inboxPrefix = inbox ? inbox.path + inboxDelimiter : null;

        const roots: MailboxTreeNode[] = [];
        const byKey = new Map<string, MailboxTreeNode>();

        for (const mb of mailboxes) {
            if (!nestUnderInbox && inbox && mb === inbox) continue;

            const delimiter = mb.delimiter || defaultDelimiter;

            let displayPath = mb.path;
            if (!nestUnderInbox && inboxPrefix && mb.path.toLowerCase().startsWith(inboxPrefix.toLowerCase())) {
                displayPath = mb.path.slice(inboxPrefix.length);
            }

            const segments = displayPath.split(delimiter).filter((s) => s.length > 0);
            if (segments.length === 0) continue;

            let level = roots;
            let accumKey = '';
            for (let i = 0; i < segments.length; i++) {
                // NUL can never appear in an IMAP mailbox name, so it is a
                // safe separator for keying hierarchy paths without collisions.
                accumKey += '\u0000' + segments[i];
                let node = byKey.get(accumKey);
                if (!node) {
                    node = {
                        name: segments[i]!,
                        mailbox: null,
                        delimiter,
                        children: [],
                        unseenTotal: 0,
                    };
                    byKey.set(accumKey, node);
                    level.push(node);
                }
                if (i === segments.length - 1) {
                    node.mailbox = mb;
                    node.name = this.isInbox(mb) ? 'Inbox' : this.displayName(mb);
                }
                level = node.children;
            }
        }

        // Keep the Inbox pinned to the top when it lives inside the tree.
        if (nestUnderInbox) {
            roots.sort((a, b) => {
                const ai = a.mailbox && this.isInbox(a.mailbox) ? 0 : 1;
                const bi = b.mailbox && this.isInbox(b.mailbox) ? 0 : 1;
                return ai - bi;
            });
        }

        roots.forEach((node) => this.rollupUnseen(node));
        return roots;
    }


    // The backend resolves and persists special-use (server \Flag → name
    // heuristic → user override) and returns it authoritatively, so the client
    // just trusts `specialUse` — no name guessing here.
    public static specialUseIcon(specialUse: string | undefined): string {
        switch (specialUse?.replace(/^\\/, '').toLowerCase()) {
            case 'inbox': return 'i-lucide-inbox';
            case 'sent': return 'i-lucide-send';
            case 'drafts': return 'i-lucide-file-edit';
            case 'trash': return 'i-lucide-trash-2';
            case 'junk': return 'i-lucide-shield-alert';
            case 'archive': return 'i-lucide-archive';
            default: return 'i-lucide-folder';
        }
    }

    private static folderIconFor(node: MailboxTreeNode): string {
        if (node.mailbox && this.isInbox(node.mailbox)) return 'i-lucide-inbox';
        return this.specialUseIcon(node.mailbox?.specialUse);
    }

    // Is the folder currently being viewed this node, or any of its descendants?
    // Matched on the resolved mailbox path rather than the URL, so it holds up no
    // matter how the active URL spells the folder. Used to auto-expand the
    // ancestors of the folder currently being viewed.
    private static subtreeContainsActive(activePath: string | undefined, node: MailboxDisplayUtils.MailboxTreeNode): boolean {
        if (!activePath) return false;
        if (node.mailbox?.path === activePath) return true;
        return node.children.some((child) => this.subtreeContainsActive(activePath, child));
    }

    // Map a folder-tree node to a (possibly nested) navigation menu item.
    // `activePath` is the real IMAP path of the mailbox the current route
    // resolves to (see `findMailboxByUrlSegments`), so the active highlight is
    // driven by mailbox identity — not by string-matching the URL, which breaks
    // when the same folder is reached via different spellings (the lowercase
    // `inbox` alias vs the real `INBOX` path, or differing case/percent-encoding).
    public static toNavItem(activePath: string | undefined, node: MailboxDisplayUtils.MailboxTreeNode, accountId: number): NavigationMenuItem {
        const unseen = node.unseenTotal;
        const item: NavigationMenuItem = {
            label: node.name,
            icon: this.folderIconFor(node),
            badge: unseen > 0 ? unseen : undefined,
            exact: false,
            active: node.mailbox ? node.mailbox.path === activePath : false,
        };
        if (node.mailbox) {
            item.to = this.folderUrl(accountId, node.mailbox);
        }
        if (node.children.length > 0) {
            item.children = node.children.map((child) => this.toNavItem(activePath, child, accountId));
            // Open the Inbox by default so its nested sub-folders are visible.
            item.defaultOpen = this.subtreeContainsActive(activePath, node)
                || (node.mailbox ? this.isInbox(node.mailbox) : false);
        }
        return item;
    }

    /**
     * Which kind of folder a path is, for per-kind settings such as the
     * "Empty Folder" button. The account's special-use mapping wins, then the
     * mailbox's own flag, then common names. Anything else is `other`.
     */
    public static folderKind(
        path: string,
        mailbox: Mailbox | undefined,
        mapping: MailboxDisplayUtils.SpecialUseMapping | null | undefined,
    ): MailboxDisplayUtils.FolderKind {
        const special = MailboxDisplayUtils.SPECIAL_FOLDER_KINDS;
        // Exact match first, since "Trash" and "trash" can both exist.
        const mapped = special.find(kind => mapping?.[kind]?.path === path)
            ?? special.find(kind => mapping?.[kind]?.path.toLowerCase() === path.toLowerCase());
        if (mapped) return mapped;

        const flag = mailbox?.specialUse?.replace(/^\\/, '').toLowerCase();
        const flagged = flag === 'junk' ? 'spam' : special.find(kind => kind === flag);
        if (flagged) return flagged;

        const lower = path.toLowerCase();
        if (lower === 'inbox') return 'inbox';
        // Names only count for kinds the account hasn't mapped elsewhere.
        if (!mapping?.trash && ['trash', 'deleted', 'deleted messages', 'deleted items'].includes(lower)) return 'trash';
        if (!mapping?.spam && ['spam', 'junk'].includes(lower)) return 'spam';
        return 'other';
    }

}

export namespace MailboxDisplayUtils {

    export const SPECIAL_FOLDER_KINDS = ['inbox', 'drafts', 'sent', 'spam', 'trash', 'archive'] as const;

    /** A special-use folder kind, or `other` for ordinary folders. */
    export type FolderKind = typeof SPECIAL_FOLDER_KINDS[number] | 'other';

    /** The account's resolved special-use folders, as the API returns them. */
    export type SpecialUseMapping = Partial<Record<typeof SPECIAL_FOLDER_KINDS[number], { path: string }>>;

    export interface Crumb {
        label: string;
        /** Set only for ancestors that exist as real (navigable) mailboxes. */
        to?: string;
    }

    export interface MailboxTreeNode {
        /** Display label for this level (leaf name, never the full path). */
        name: string;
        /** The real mailbox at this node, or null for a synthetic parent level. */
        mailbox: Mailbox | null;
        delimiter: string;
        children: MailboxTreeNode[];
        /** Own unseen count plus all descendants (for collapsed-parent badges). */
        unseenTotal: number;
    }


}