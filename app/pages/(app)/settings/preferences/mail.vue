<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { usePreferencesStore } from '~/composables/stores/usePreferencesStore';
import type { MailboxDisplayUtils } from '~/utils/mailboxDisplay';

useSeoMeta({
	title: 'Mail Preferences | Delivr',
	description: 'Control how reading mail behaves',
});

const toast = useToast()

// ── Global preferences ──
const preferencesStore = usePreferencesStore();
await preferencesStore.use();

// Local, staged copy — edits only persist when the user clicks Save.
const state = reactive({
	autoMarkSeen: preferencesStore.autoMarkSeen.value,
	nestUnderInbox: preferencesStore.nestUnderInbox.value,
	folderDragDrop: preferencesStore.folderDragDrop.value,
	emptyFolderButtonFolders: [...preferencesStore.emptyFolderButtonFolders.value],
	searchCurrentFolder: preferencesStore.searchCurrentFolder.value,
});

const emptyFolderButtonOptions: { label: string; value: MailboxDisplayUtils.FolderKind }[] = [
	{ label: 'Inbox', value: 'inbox' },
	{ label: 'Drafts', value: 'drafts' },
	{ label: 'Sent', value: 'sent' },
	{ label: 'Archive', value: 'archive' },
	{ label: 'Spam', value: 'spam' },
	{ label: 'Trash', value: 'trash' },
	{ label: 'Other folders', value: 'other' },
];

// Order doesn't matter, so compare as sets.
const emptyFolderButtonChanged = computed(() => {
	const saved = preferencesStore.emptyFolderButtonFolders.value;
	return state.emptyFolderButtonFolders.length !== saved.length
		|| state.emptyFolderButtonFolders.some(kind => !saved.includes(kind));
});

const saving = ref(false)

// Enable Save only when something actually changed.
const isDirty = computed(() =>
	state.autoMarkSeen !== preferencesStore.autoMarkSeen.value
	|| state.nestUnderInbox !== preferencesStore.nestUnderInbox.value
	|| state.folderDragDrop !== preferencesStore.folderDragDrop.value
	|| emptyFolderButtonChanged.value
	|| state.searchCurrentFolder !== preferencesStore.searchCurrentFolder.value
)

async function onSubmit(_event: FormSubmitEvent<typeof state>) {
	saving.value = true
	try {
		await preferencesStore.update({
			autoMarkSeen: state.autoMarkSeen,
			nestUnderInbox: state.nestUnderInbox,
			folderDragDrop: state.folderDragDrop,
			// A new array would always count as changed, so only send it when it did.
			emptyFolderButtonFolders: emptyFolderButtonChanged.value ? [...state.emptyFolderButtonFolders] : undefined,
			searchCurrentFolder: state.searchCurrentFolder,
		})
		toast.add({
			title: 'Preferences saved',
			description: 'Your mail preferences have been updated.',
			icon: 'i-lucide-check',
			color: 'success',
		})
	} catch (error) {
		toast.add({
			title: 'Error',
			description: (error as Error).message || 'An unexpected error occurred while saving your preferences.',
			icon: 'i-lucide-alert-circle',
			color: 'error',
		})
	} finally {
		saving.value = false
	}
}
</script>

<template>
	<UDashboardPanel id="settings" :ui="{ body: 'lg:py-12 lg:gap-12 w-full lg:max-w-3xl mx-auto' }">
		<template #header>
			<DashboardPageHeader
				title="Mail Preferences"
				icon="i-lucide-mail"
				description="Control how reading mail behaves"
			/>
		</template>

		<template #body>
			<DashboardPageBody>
				<UForm :state="state" @submit="onSubmit" class="flex flex-col space-y-6">
					<!-- Header -->
					<div>
						<h2 class="text-xl font-semibold text-white">Mail Preferences</h2>
						<p class="text-sm text-slate-400 mt-1">Control how reading mail behaves</p>
					</div>

					<!-- Mail Preferences Card -->
					<div class="rounded-xl border border-slate-800 bg-slate-900/60 backdrop-blur-sm overflow-hidden">
						<div class="px-6 py-4 border-b border-slate-800">
							<div class="flex items-center gap-3">
								<div class="w-10 h-10 rounded-lg bg-sky-500/10 flex items-center justify-center">
									<UIcon name="i-lucide-mail-open" class="w-5 h-5 text-sky-400" />
								</div>
								<div>
									<h3 class="font-medium text-white">Reading</h3>
									<p class="text-sm text-slate-400">How messages behave when you open them</p>
								</div>
							</div>
						</div>

						<div class="p-6">
							<UFormField
								name="autoMarkSeen"
								label="Auto-mark as read"
								description="Automatically mark an email as read shortly after you open it."
								class="flex max-sm:flex-col justify-between items-start gap-4"
								:ui='{
									root: "w-full sm:w-auto",
									container: "w-full sm:w-auto",
								}'
							>
								<UCheckbox v-model="state.autoMarkSeen" />
							</UFormField>
						</div>
					</div>

					<!-- Folders Card -->
					<div class="rounded-xl border border-slate-800 bg-slate-900/60 backdrop-blur-sm overflow-hidden">
						<div class="px-6 py-4 border-b border-slate-800">
							<div class="flex items-center gap-3">
								<div class="w-10 h-10 rounded-lg bg-sky-500/10 flex items-center justify-center">
									<UIcon name="i-lucide-folder-tree" class="w-5 h-5 text-sky-400" />
								</div>
								<div>
									<h3 class="font-medium text-white">Folders</h3>
									<p class="text-sm text-slate-400">How the folder sidebar is organised</p>
								</div>
							</div>
						</div>

						<div class="p-6">
							<UFormField
								name="nestUnderInbox"
								label="Nest folders under Inbox"
								description="Show sub-folders of the Inbox nested beneath it, instead of as top-level folders."
								class="flex max-sm:flex-col justify-between items-start gap-4"
								:ui='{
									root: "w-full sm:w-auto",
									container: "w-full sm:w-auto",
								}'
							>
								<UCheckbox v-model="state.nestUnderInbox" />
							</UFormField>

							<USeparator class="my-6" />

							<UFormField
								name="folderDragDrop"
								label="Drag-and-drop folders"
								description="Reorganise folders by dragging them in the sidebar — onto another folder to nest, or into the empty space to move to the top level."
								class="flex max-sm:flex-col justify-between items-start gap-4"
								:ui='{
									root: "w-full sm:w-auto",
									container: "w-full sm:w-auto",
								}'
							>
								<UCheckbox v-model="state.folderDragDrop" />
							</UFormField>

							<USeparator class="my-6" />

							<UFormField
								name="emptyFolderButtonFolders"
								label="Empty Folder button"
								description="Folders that show the Empty Folder button in the toolbar."
								class="flex max-sm:flex-col justify-between items-start gap-4"
								:ui='{
									root: "w-full sm:w-auto",
									container: "w-full sm:w-auto",
								}'
							>
								<UCheckboxGroup
									v-model="state.emptyFolderButtonFolders"
									:items="emptyFolderButtonOptions"
								/>
							</UFormField>
						</div>
					</div>

					<!-- Search Card -->
					<div class="rounded-xl border border-slate-800 bg-slate-900/60 backdrop-blur-sm overflow-hidden">
						<div class="px-6 py-4 border-b border-slate-800">
							<div class="flex items-center gap-3">
								<div class="w-10 h-10 rounded-lg bg-sky-500/10 flex items-center justify-center">
									<UIcon name="i-lucide-search" class="w-5 h-5 text-sky-400" />
								</div>
								<div>
									<h3 class="font-medium text-white">Search</h3>
									<p class="text-sm text-slate-400">Where the mail search looks</p>
								</div>
							</div>
						</div>

						<div class="p-6">
							<UFormField
								name="searchCurrentFolder"
								label="Search the current folder by default"
								description="Start the search in the folder you have open. Remove the in: filter to search all folders. When off, every search starts in all folders."
								class="flex max-sm:flex-col justify-between items-start gap-4"
								:ui='{
									root: "w-full sm:w-auto",
									container: "w-full sm:w-auto",
								}'
							>
								<UCheckbox v-model="state.searchCurrentFolder" />
							</UFormField>
						</div>
					</div>

					<!-- Save -->
					<div class="flex justify-end">
						<UButton
							label="Save Changes"
							type="submit"
							color="primary"
							icon="i-lucide-save"
							:loading="saving"
							:disabled="!isDirty"
						/>
					</div>
				</UForm>
			</DashboardPageBody>
		</template>
	</UDashboardPanel>
</template>
