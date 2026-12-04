/** The "sequence" block in a sketch's package.json */
export interface SketchInfo {
  content: string | number
  author?: string
  /** Exclude this sketch from the sequence */
  disabled?: boolean | "true" | "false"
}

export interface Sequence {
  url: string
  content: string
  nextContent: string
  author: string
  count: number
}

interface LoadedSequence {
  sequenceId: number
  iframe: HTMLIFrameElement
}

function loadIframe(url: string, target: HTMLElement): Promise<HTMLIFrameElement> {
  return new Promise((resolve) => {
    const iframe = document.createElement("iframe")
    iframe.src = url
    iframe.addEventListener("load", () => resolve(iframe))
    target.appendChild(iframe)
  })
}

function getFilterFromUrl(): string | undefined {
  // split hash into elements (works with any number of hash parameters)
  const hashElements = window.location.hash.substring(1).split("&")
  for (const element of hashElements) {
    if (element.startsWith("filter=")) {
      const hashFilter = decodeURIComponent(element.substring(7))
      if (hashFilter.length > 0) {
        console.log("found filter in url hash:", hashFilter)
        return hashFilter
      }
    }
  }
  return undefined
}

export class SequenceRunner extends EventTarget {

  sequences: Sequence[]
  sequencesFiltered: Sequence[] = []
  currentFilter: string | undefined
  currentSequence: LoadedSequence | undefined
  preloadedSequence: LoadedSequence | undefined
  main: HTMLElement
  startContent: string

  constructor(sequences: Sequence[], startContent: string) {

    super()

    this.main = document.querySelector("main")!
    this.sequences = sequences
    this.startContent = startContent

    window.onpopstate = () => {
      this.setFilter(getFilterFromUrl())
      this.restart()
    }

    this.setFilter(getFilterFromUrl())

    window.addEventListener("message", (event) => {
      if (event.data === "finished") {
        this.activatePreloaded()
      }
    }, false)
  }

  show(isVisible: boolean) {
    this.main.style.visibility = isVisible ? "visible" : "hidden"
  }

  async activatePreloaded() {

    if (!this.preloadedSequence) {
      console.warn("no preloaded sequence to activate")
      return
    }

    if (this.currentSequence) {
      this.main.removeChild(this.currentSequence.iframe)
      this.currentSequence = undefined
    }

    const current = this.preloadedSequence
    this.currentSequence = current
    this.preloadedSequence = undefined
    console.log("activate sequence", current)

    const sequence = this.sequencesFiltered[current.sequenceId]
    this.dispatchEvent(new CustomEvent<Sequence>("sequencechanged", { detail: sequence }))

    current.iframe.style.zIndex = "99"
    current.iframe.contentWindow?.focus()
    current.iframe.contentWindow?.postMessage("started", "*")
    sequence.count++

    const nextSequenceId = selectNextSequenceId(sequence.nextContent, this.sequencesFiltered)

    this.preload(nextSequenceId)
  }

  async preload(sequenceIdToLoad: number) {

    if (this.preloadedSequence) {
      throw new Error("preload called while already preloading")
    }

    console.log("preloading", this.sequencesFiltered[sequenceIdToLoad])
    const iframe = await loadIframe(this.sequencesFiltered[sequenceIdToLoad].url, this.main)
    iframe.style.zIndex = "-99"

    this.preloadedSequence = {
      sequenceId: sequenceIdToLoad,
      iframe,
    }
  }

  setFilter(filter: string | undefined) {
    console.log("set filter", filter)

    this.currentFilter = filter
    this.sequencesFiltered = this.sequences
      .filter((seq) => this.currentFilter === undefined || seq.author === this.currentFilter)
      .map(seq => ({ ...seq, count: 0 }))

    const hash = filter ? `#filter=${encodeURIComponent(filter)}` : ""
    if (window.location.hash !== hash)
      history.pushState(null, "", window.location.pathname + hash)

    this.clear()
  }

  clear() {

    if (this.currentSequence) {
      this.main.removeChild(this.currentSequence.iframe)
      this.currentSequence = undefined
    }
    if (this.preloadedSequence) {
      this.main.removeChild(this.preloadedSequence.iframe)
      this.preloadedSequence = undefined
    }
  }

  async restart() {

    const hasConfiguredStart = this.sequencesFiltered.some(s => s.content === this.startContent)
    const startContent = hasConfiguredStart
      ? this.startContent
      : this.sequencesFiltered[0]?.content
    if (startContent === undefined) {
      console.error("Can't restart because the current filter has no sequences")
      return
    }

    if (!hasConfiguredStart) {
      console.warn(
        `Can't find start sequence with content ${this.startContent}; starting with content ${startContent} instead`
      )
    }

    const startContentSequences = this.sequencesFiltered.filter(s => s.content === startContent)
    if (startContentSequences.length <= 0) {
      console.error("Can't find start sequence with content:", startContent, "sequences: ", this.sequences)
      return
    }
    const sequence = startContentSequences[Math.floor(Math.random() * startContentSequences.length)]
    const globalSequenceId = this.sequencesFiltered.indexOf(sequence)
    await this.preload(globalSequenceId)

    this.activatePreloaded()

    this.show(true)
  }

  getCurrentSequenceId(): number {
    return this.currentSequence ? this.currentSequence.sequenceId : -1
  }
}

function selectNextSequenceId(content: string, sequences: Sequence[]): number {

  const matchingSequenceIds = sequences
    .map((_, index) => index)
    .filter((seqId) => sequences[seqId].content === content)

  sequences.forEach(seq => { seq.count = Math.max(1, seq.count) })
  const lowestCount = matchingSequenceIds
    .map(seqId => sequences[seqId].count)
    .reduce((prev, curr) => Math.min(prev, curr), Number.POSITIVE_INFINITY)

  const matchingSequencesWithLowestCount = matchingSequenceIds
    .filter(seqId => sequences[seqId].count === lowestCount)

  if (matchingSequencesWithLowestCount.length > 0) {
    const randomIndex = Math.floor(Math.random() * matchingSequencesWithLowestCount.length)
    return matchingSequencesWithLowestCount[randomIndex]
  }

  return 0 // Return 0 if no matching sequence is found
}
