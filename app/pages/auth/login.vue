<script setup lang="ts">
import * as z from "zod";
import type { FormSubmitEvent, AuthFormField } from "@nuxt/ui";
import { useUserInfoStore } from "~/composables/stores/useUserStore";
import { usePreferencesStore } from "~/composables/stores/usePreferencesStore";
import { useMailAccountsStore } from "~/composables/stores/useMailAccountsStore";
import { useSelectedMailAccountStore } from "~/composables/stores/useSelectedMailAccountStore";

const isSignupEnabled = useRuntimeConfig().public.isSignupEnabled;

definePageMeta({
    layout: "auth",
});

useSeoMeta({
    title: "Login | Delivr",
    description: "Login to your account",
});

const route = useRoute();
let redirectUrl = route.query.url?.toString() || "/";

// Ensure redirectUrl is a safe path within the application
if (!redirectUrl.startsWith("/")) {
    redirectUrl = "/";
}


const toast = useToast();

const fields: AuthFormField[] = [
    {
        name: "username",
        type: "text",
        label: "Username",
        placeholder: "Enter your username",
        required: true,
    },
    {
        name: "password",
        label: "Password",
        type: "password",
        placeholder: "Enter your password",
        required: true,
    },
    {
        name: "remember",
        label: "Remember me",
        type: "checkbox",
        description: "You will stay logged in for 30 days.",
    },
];

const schema = z.object({
    username: z
        .string("Username is required")
        .trim()
        .min(1, "Username is required"),
    password: z
        .string("Password is required")
        .trim()
        .min(1, "Password is required"),
    remember: z.boolean().optional(),
});

type Schema = z.output<typeof schema>;

async function onSubmit(payload: FormSubmitEvent<Schema>) {
    const result = await useAPI((api) => {
        return api.postAuthLogin({ body: payload.data });
    });

    if (result.success) {
        updateAPIClient(result.data.token);

        const sessionToken = useCookie("dla_session_token", {
            path: "/",
            secure: true,
            sameSite: "lax",
            httpOnly: false,
            maxAge: payload.data.remember ? 60 * 60 * 24 * 30 : undefined, // 30 days
        });

        sessionToken.value = result.data.token;
        // The cookie is written when Vue flushes its watchers, and the stores
        // read it back before each request, so let that happen first.
        await nextTick();

        // Another user may have been logged in on this tab (logout, an expired
        // token and account deletion all end up here without a reload), so load
        // this user's data afresh, in parallel. The route guard then finds it
        // loaded after the redirect instead of fetching it again.
        useSelectedMailAccountStore().set(null);
        await Promise.all([
            useUserInfoStore().refresh(),
            usePreferencesStore().refresh(),
            useMailAccountsStore().refresh(),
        ]);

        toast.add({
            title: "Login Successful",
            description: "You have been logged in successfully.",
        });

        await navigateTo(redirectUrl.toString());
        return;
    } else {
        if ((result.code as number) === 401) {
            toast.add({
                title: "Invalid Username or Password",
                description: "Please check your credentials and try again.",
                icon: "i-lucide-alert-circle",
                color: "error",
            });
        } else {
            toast.add({
                title: "Login Failed",
                description: result.message || "An error occurred during login. Please try again later.",
                icon: "i-lucide-alert-circle",
                color: "error",
            });
        }
    }
}
</script>

<template>
    <UAuthForm
        :schema="schema"
        title="Login"
        description="Enter your credentials to access your account."
        icon="i-lucide-user"
        :fields="fields"
        @submit="onSubmit"
        :submit="{
            label: 'Login',
        }"
    >
        <template #footer>
            <div class="text-center text-sm">
                Forgot your password?
                <NuxtLink
                    to="/auth/forgot-password"
                    class="text-sky-400 hover:underline"
                >
                    Reset here
                </NuxtLink>
            </div>
            <div v-if="isSignupEnabled" class="text-center text-sm mt-2">
                Don't have an account?
                <NuxtLink
                    to="/auth/signup"
                    class="text-sky-400 hover:underline"
                >
                    Sign up
                </NuxtLink>
            </div>
        </template>
    </UAuthForm>
</template>
