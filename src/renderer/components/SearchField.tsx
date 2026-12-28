import { Search } from 'lucide-react'
import type { Ref } from 'react'
import styles from './SearchField.module.css'

interface SearchFieldProps {
  /** Such as "Search games". */
  label: string
  value: string
  onChange: (value: string) => void
  ref?: Ref<HTMLInputElement>
}

/** Goes below the title of a page. Escape and the button at its end clear it. */
export function SearchField({ label, value, onChange, ref }: SearchFieldProps) {
  return (
    <label className={styles.search}>
      <Search size={16} />
      <input
        ref={ref}
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  )
}
