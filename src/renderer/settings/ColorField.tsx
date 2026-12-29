import { COLORS, type Color } from '../../shared/settings.ts'
import styles from './ColorField.module.css'

interface ColorFieldProps {
  value: Color
  onChange: (value: Color) => void
}

/** The colors for the window, each in its own color. */
export function ColorField({ value, onChange }: ColorFieldProps) {
  return (
    <div className={styles.colors} role="radiogroup" aria-label="Color">
      {COLORS.map((color) => {
        const name = color[0].toUpperCase() + color.slice(1)
        return (
          <input
            key={color}
            type="radio"
            name="color"
            data-color={color}
            aria-label={name}
            title={name}
            checked={color === value}
            onChange={() => onChange(color)}
          />
        )
      })}
    </div>
  )
}
