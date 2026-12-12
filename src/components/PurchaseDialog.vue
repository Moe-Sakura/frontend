<script setup lang="ts">
import { computed, watch } from 'vue'
import { ArrowUpRight, ChevronDown, Monitor, ShoppingCart, X } from '@lucide/vue'
import { groupPurchases } from '@/api/vndbPurchases'
import { useSearchStore } from '@/stores/search'
import { useUIStore } from '@/stores/ui'
import { playTap, playTransitionDown, playTransitionUp } from '@/composables/useSound'
import { formatLanguage, formatPlatform } from '@/utils/vndbFormat'
import { Button } from '@/components/ui/button'
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog'
import DlsiteCoupon from './DlsiteCoupon.vue'

const searchStore = useSearchStore()
const uiStore = useUIStore()
const groups = computed(() => groupPurchases(searchStore.purchaseLinks))
const hasDlsite = computed(() => groups.value.some(group => group.id === 'dlsite'))

// 浮动购物车和「作品介绍」共用同一个弹窗，切换时不保留第二层遮罩。
watch(() => uiStore.isPurchaseDialogOpen, open => {
  if (open) playTransitionUp()
  else playTransitionDown()
})
watch(() => searchStore.purchaseLinks, links => {
  if (!links.length) uiStore.isPurchaseDialogOpen = false
})

function onOpenChange(open: boolean) {
  if (open) uiStore.openPurchaseDialog()
  else uiStore.isPurchaseDialogOpen = false
}
</script>

<template>
  <Dialog
    v-if="searchStore.purchaseLinks.length && searchStore.vndbInfo"
    :key="searchStore.vndbInfo.id"
    :open="uiStore.isPurchaseDialogOpen"
    @update:open="onOpenChange"
  >
    <DialogTrigger as-child>
      <slot />
    </DialogTrigger>
    <DialogContent
      :show-close-button="false"
      class="flex max-h-[92dvh] max-w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden rounded-3xl border-white/50 bg-slate-50/95 p-0 shadow-2xl backdrop-blur-xl sm:max-w-[46rem] dark:border-slate-700/70 dark:bg-slate-900/95"
      data-local-shortcuts
    >
      <DialogHeader class="flex-row items-center gap-3 border-b border-slate-200/70 bg-white/60 px-4 py-4 text-left sm:px-6 dark:border-slate-700/60 dark:bg-slate-800/50">
        <span class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-theme-primary to-theme-accent text-white shadow-lg shadow-theme-primary/25">
          <ShoppingCart :size="20" />
        </span>
        <div class="min-w-0 flex-1">
          <DialogTitle class="font-bold text-gray-800 dark:text-white">购买正版</DialogTitle>
          <DialogDescription class="mt-1 line-clamp-2 text-sm break-words text-gray-500 dark:text-slate-400">
            {{ searchStore.vndbInfo.mainName }}
          </DialogDescription>
        </div>
        <DialogClose as-child>
          <Button variant="ghost" size="icon-sm" class="rounded-full text-gray-500 dark:text-slate-300" aria-label="关闭购买弹窗">
            <X class="size-5" />
          </Button>
        </DialogClose>
      </DialogHeader>
      <div class="purchase-scroll min-h-0 overflow-y-auto overscroll-contain p-3 sm:p-6">
        <DlsiteCoupon v-if="hasDlsite" class="mb-5" />
        <div class="mb-3 flex items-center justify-between gap-2 px-1">
          <h3 class="text-sm font-bold text-slate-700 dark:text-slate-200">正式版购买渠道</h3>
          <span class="text-xs text-slate-500 dark:text-slate-400">{{ groups.length }} 个渠道 · {{ searchStore.purchaseLinks.length }} 个版本</span>
        </div>
        <div class="space-y-4">
          <details
            v-for="group in groups"
            :key="group.id"
            open
            class="group/store overflow-hidden rounded-2xl border border-slate-200/90 bg-white/90 shadow-sm dark:border-slate-700/80 dark:bg-slate-800/80"
          >
            <summary
              class="flex cursor-pointer list-none items-center gap-2.5 bg-slate-50/80 px-3 py-3 select-none sm:px-5 dark:bg-white/[.035]"
            >
              <img :src="`/store-icons/${group.id}.png`" alt="" width="32" height="32" class="size-8 rounded-lg bg-white object-contain" />
              <h4 class="font-bold text-slate-900 dark:text-white">{{ group.name }}</h4>
              <span class="rounded-full bg-slate-200/65 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-700 dark:text-slate-300">{{ group.versions.length }} 个版本</span>
              <ChevronDown class="ml-auto size-4 shrink-0 text-slate-400 transition-transform group-open/store:rotate-180" />
            </summary>
            <a
              v-for="version in group.versions"
              :key="version.url"
              :href="version.url"
              target="_blank"
              rel="noopener noreferrer"
              class="group/link flex items-center gap-3 border-t border-slate-100 px-3 py-3 transition-colors hover:bg-theme-primary/5 focus-visible:bg-theme-primary/5 sm:px-5 dark:border-slate-700/80 dark:hover:bg-theme-primary/10"
              @click="playTap()"
            >
              <div class="min-w-0 flex-1 space-y-1.5 break-words">
                <p class="text-sm leading-snug font-medium text-slate-800 dark:text-slate-100">{{ version.title }}</p>
                <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span v-if="version.region" class="rounded-md bg-blue-100 px-1.5 py-0.5 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                    {{ version.region }}
                  </span>
                  <span v-for="lang in version.languages" :key="lang" class="rounded-md bg-theme-primary/8 px-1.5 py-0.5 text-theme-primary-dark dark:bg-theme-primary/15 dark:text-theme-primary-lighter">
                    {{ formatLanguage(lang) }}
                  </span>
                  <span v-if="version.platforms.length" class="inline-flex items-center gap-1">
                    <Monitor class="size-3.5 shrink-0" />{{ version.platforms.map(formatPlatform).join(' / ') }}
                  </span>
                  <span v-if="version.publisher">·&nbsp; {{ version.publisher }}</span>
                </div>
              </div>
              <span class="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition-colors group-hover/link:bg-theme-primary group-hover/link:text-white dark:bg-slate-700/60 dark:text-slate-300">
                <ArrowUpRight :size="17" />
              </span>
            </a>
          </details>
        </div>
      </div>
    </DialogContent>
  </Dialog>
</template>

<style scoped>
.purchase-scroll {
  scrollbar-width: thin;
  scrollbar-color: rgba(var(--brand-primary), .4) transparent;
}
summary::-webkit-details-marker { display: none; }
</style>
