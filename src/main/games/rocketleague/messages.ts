/** More than the game would ever say at once. */
const MAX_LENGTH = 1024 ** 2

/** Takes messages out of a stream of JSON objects that has nothing in between them. */
export class MessageReader {
  private text = ''
  /** How much of the text has been looked at, and how deep that is inside of an object. */
  private position = 0
  private depth = 0
  private isInText = false

  add(more: string): unknown[] {
    const messages: unknown[] = []
    this.text += more
    let start = 0
    for (; this.position < this.text.length; this.position++) {
      const letter = this.text[this.position]
      if (this.isInText) {
        if (letter === '\\') this.position++
        else if (letter === '"') this.isInText = false
      } else if (letter === '"') {
        this.isInText = this.depth > 0
      } else if (letter === '{') {
        if (this.depth++ === 0) start = this.position
      } else if (letter === '}' && this.depth > 0 && --this.depth === 0) {
        messages.push(JSON.parse(this.text.slice(start, this.position + 1)))
        start = this.position + 1
      }
    }
    this.text = this.text.slice(start)
    this.position -= start
    if (this.text.length > MAX_LENGTH) throw new Error('There is no end to this message.')
    return messages
  }
}
