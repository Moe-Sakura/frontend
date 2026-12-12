import { Button } from '@cloudflare/kumo/components/button'
import { Dialog } from '@cloudflare/kumo/components/dialog'
import { m } from '@/paraglide/messages.js'
import type { ReactElement } from 'react'

export function ConfirmHistoryClear({ trigger, onConfirm }: { trigger: ReactElement; onConfirm: () => void }) {
  return <Dialog.Root role="alertdialog">
    <Dialog.Trigger render={trigger} />
    <Dialog className="sg-confirm-dialog space-y-5 p-5">
      <Dialog.Title className="font-semibold">{m.confirm_clear_history()}</Dialog.Title>
      <div className="flex justify-end gap-2">
        <Dialog.Close render={<Button type="button" variant="secondary" />}>{m.cancel()}</Dialog.Close>
        <Dialog.Close render={<Button type="button" variant="destructive" onClick={onConfirm} />}>{m.clear()}</Dialog.Close>
      </div>
    </Dialog>
  </Dialog.Root>
}
