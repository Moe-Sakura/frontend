<script setup lang="ts">
import { ArrowRight, Ticket } from '@lucide/vue'
import voucherArt from '@/assets/dlsite-voucher.svg'
import { playTap } from '@/composables/useSound'

const couponUrl = 'https://cn.dlsite-coupon.com/kol_searchgal/?utm_source=indep_y&utm_content=cppg_kol_searchgal&cpid=03df50c2-cb35-47da-9751-d4df5adf96db&oid=e4d0c6a7-1e2f-43a9-ba3c-7ed59bf9bcdb'
</script>

<template>
  <a
    :href="couponUrl"
    target="_blank"
    rel="sponsored noopener noreferrer"
    class="coupon relative isolate block overflow-hidden rounded-2xl px-4 py-5 text-white sm:px-7 sm:py-6"
    @click="playTap()"
  >
    <svg viewBox="0 0 272 176" class="voucher" aria-hidden="true">
      <image :href="voucherArt" width="272" height="176" />
      <g transform="translate(46 62) rotate(-15)">
        <rect x="28" y="13" width="68" height="68" rx="14" fill="#fff" />
        <image href="/store-icons/dlsite.png" x="31" y="16" width="62" height="62" />
      </g>
    </svg>
    <strong class="block text-xl leading-tight font-bold tracking-tight sm:text-[28px]">
      领取 DLsite <span class="text-amber-200">专属优惠价</span>
    </strong>
    <span class="mt-2 block text-xs leading-relaxed text-white/95 sm:text-sm">先领优惠，再去 DLsite 购买游戏更划算。</span>
    <span class="claim mt-4 inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold sm:px-5 sm:py-2.5">
      <Ticket class="size-4 -rotate-12" />立即领取<ArrowRight class="size-4" />
    </span>
  </a>
</template>

<style scoped>
.coupon {
  background:
    radial-gradient(ellipse at 80% 115%, #ffad50, transparent 40%),
    radial-gradient(ellipse at 5% 0%, #ad4bff, transparent 60%),
    linear-gradient(110deg, #8d28d9, #ea187d 58%, #ff646c);
  box-shadow: inset 0 1px 0 #ffffff52, 0 7px 20px -9px #ec368b88;
}
.coupon::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -2;
  background: radial-gradient(#ffffff38 1px, transparent 1.5px) 0 0 / 10px 10px;
  mask-image: linear-gradient(100deg, transparent 25%, black);
}
.voucher {
  position: absolute;
  z-index: -1;
  right: 4%;
  top: 50%;
  width: 40%;
  max-height: 100%;
  transform: translateY(-50%);
  filter: drop-shadow(0 9px 8px #9d0c534f);
}
.claim {
  position: relative;
  overflow: hidden;
  background: linear-gradient(#fffbd9, #ffdb71);
  color: #992c33;
  box-shadow: 0 3px 0 #e98b39, 0 6px 12px #90154566;
}
@media (prefers-reduced-motion: no-preference) {
  .claim::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(110deg, transparent 35%, #ffffffb0, transparent 65%);
    animation: glint 4.5s ease-in-out infinite;
  }
  @keyframes glint {
    0%, 65% { transform: translateX(-100%); }
    95%, 100% { transform: translateX(100%); }
  }
}
@media (max-width: 590px) {
  .voucher { top: auto; bottom: 0; right: 0; transform: none; width: auto; max-height: 54%; }
}
@media (max-width: 420px) {
  .voucher { max-width: 40%; bottom: -1%; }
}
</style>
