
/**
 * Callers that need the data at the same time (route guard, layout, page) share one request:
 * `refreshIfNeeded()` joins a refresh that is already in flight. Only the newest `refresh()` writes
 * the state, and `clear()` discards the result of one still in flight.
 */

/** Refreshes in flight, per store key, for each Nuxt app (one per request on the server). */
const pendingRefreshesByApp = new WeakMap<object, Map<string, Promise<void>>>();

export abstract class BasicAbstractStore<T> {
    
    protected readonly options: BasicAbstractStore.Options;

    protected readonly state: Ref<T | null>;

    private readonly pendingRefreshes: Map<string, Promise<void>>;

    protected constructor(
        protected readonly storeKey: string,
        options?: BasicAbstractStore.InitOptions
    ) {

        // default options
        this.options = {
            enableAutoFetchIfEmpty: false,
            ...options
        };

        this.state = useState<T | null>(this.storeKey, () => null);

        const nuxtApp = useNuxtApp();
        let pendingRefreshes = pendingRefreshesByApp.get(nuxtApp);
        if (!pendingRefreshes) {
            pendingRefreshes = new Map();
            pendingRefreshesByApp.set(nuxtApp, pendingRefreshes);
        }
        this.pendingRefreshes = pendingRefreshes;

    }

    protected abstract fetchData(): Promise<T | null>;

    protected useRaw(): Ref<T | null> {
        return this.state;
    }
    

    async use(): Promise<Readonly<Ref<T | null>>> {
        if (this.options.enableAutoFetchIfEmpty) {
            await this.refreshIfNeeded();
        }
        return this.useRaw();
    }


    /** Always fetches. Callers of `refreshIfNeeded()` meanwhile wait for this request. */
    async refresh() {
        const pending = this.pendingRefreshes;
        let request: Promise<void> | undefined;
        request = (async () => {
            const data = await this.fetchData();
            // A newer refresh() or a clear() since this one started owns the state now.
            if (pending.get(this.storeKey) === request) {
                this.useRaw().value = data;
            }
        })();

        pending.set(this.storeKey, request);
        try {
            await request;
        } finally {
            if (pending.get(this.storeKey) === request) {
                pending.delete(this.storeKey);
            }
        }
    }

    /** Fetches only if the state is empty, joining a refresh that is already in flight. */
    async refreshIfNeeded() {
        if (this.isValid(this.useRaw())) {
            return;
        }
        await (this.pendingRefreshes.get(this.storeKey) ?? this.refresh());
    }

    async clear() {
        this.pendingRefreshes.delete(this.storeKey);
        this.useRaw().value = null;
    }

    public isValid(data: Readonly<Ref<T | null>>): data is Ref<T> {
        return data.value !== null;
    }

}


export abstract class BasicAbstractStoreWithMetadata<T, MetaT> extends BasicAbstractStore<T> {

    protected declare readonly options: BasicAbstractStore.OptionsWithMetadata<MetaT>;

    protected readonly metadataState: Ref<MetaT>;

    protected constructor(
        storeKey: string,
        options: BasicAbstractStore.InitOptionsWithMetadata<MetaT>
    ) {
        super(storeKey, options);

        this.metadataState = useState<MetaT>(`${this.storeKey}_metadata`, () => options.defaultMetadata);
    }

    protected useMetadataRaw(): Ref<MetaT> {
        return this.metadataState;
    }

    async useMetadata(): Promise<Readonly<Ref<MetaT>>> {
        return this.useMetadataRaw();
    }

    override async clear() {
        await super.clear();
        this.useMetadataRaw().value = this.options.defaultMetadata;
    }

}


export abstract class ModifiableAbstractStore<T, UpdateT = T> extends BasicAbstractStore<T> {

    abstract update(updates: UpdateT): Promise<void>;

}

export abstract class ModifiableAbstractStoreWithMetadata<T, MetaT, UpdateT = T> extends BasicAbstractStoreWithMetadata<T, MetaT> {
    
    abstract update(updates: UpdateT): Promise<void>;

    abstract updateMetadata(updates: Partial<MetaT>): Promise<void>;

}


export namespace BasicAbstractStore {

    export interface Options {
        enableAutoFetchIfEmpty: boolean;
    }

    export type InitOptions = Partial<Options>;

    export interface OptionsWithMetadata<MetaT> extends Options {
        defaultMetadata: MetaT;
    }

    export type InitOptionsWithMetadata<MetaT> = InitOptions & OptionsWithMetadata<MetaT>;

}