import { InputArea } from '@cloudflare/kumo/components/input'
import { highlight, languages } from 'prismjs/components/prism-core'
import 'prismjs/components/prism-css'
import 'prismjs/components/prism-clike'
import 'prismjs/components/prism-javascript'
import 'prismjs/components/prism-markup'
import 'prismjs/themes/prism-tomorrow.css'
import { useRef } from 'react'
import { RichText } from './RichText'

export function CodeEditor({ label, language, value, onChange }: {
  label: string
  language: 'css' | 'javascript' | 'markup'
  value: string
  onChange: (value: string) => void
}) {
  const backdrop = useRef<HTMLDivElement>(null)
  const grammar = languages[language]
  const html = grammar ? highlight(value, grammar, language) : value.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const layout = 'm-0 box-border w-full whitespace-pre-wrap break-words border-0 p-3 font-mono text-sm leading-6 [tab-size:2]'

  return (
    <div className="sg-code-surface relative overflow-hidden bg-[#1e1e1e] text-white">
      <div aria-hidden="true" ref={backdrop} className={`pointer-events-none absolute inset-0 overflow-hidden ${layout}`}>
        <RichText html={`${html}\n`} />
      </div>
      <InputArea aria-label={label} rows={7} spellCheck={false} className={`sg-code-editor relative block resize-y overflow-auto ${layout}`}
        onScroll={(event) => {
          if (backdrop.current) {
            backdrop.current.scrollTop = event.currentTarget.scrollTop
            backdrop.current.scrollLeft = event.currentTarget.scrollLeft
          }
        }}
        value={value}
        onChange={(event) => { onChange(event.currentTarget.value) }}
      />
    </div>
  )
}
