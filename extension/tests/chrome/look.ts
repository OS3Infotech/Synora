/** What a look at a page would show, measured: runs inside the page. */
export interface Look {
  faults: string[]
  facts: string
}

export function look(): Look {
  const faults: string[] = []
  const scope: Element = document.querySelector('dialog[open]') ?? document.body
  const name = (el: Element) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? `.${el.className.split(' ')[0]}` : ''} “${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}”`
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
  const rgba = (colour: string) => {
    canvas.clearRect(0, 0, 1, 1)
    canvas.fillStyle = colour
    canvas.fillRect(0, 0, 1, 1)
    return [...canvas.getImageData(0, 0, 1, 1).data]
  }
  const light = ([r, g, b]: number[]) => {
    const [x, y, z] = [r, g, b].map((part) => (part / 255 <= 0.04045 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4))
    return 0.2126 * x + 0.7152 * y + 0.0722 * z
  }
  const ground = (el: Element | null): number[] => {
    for (let at = el; at; at = at.parentElement) {
      const colour = rgba(getComputedStyle(at).backgroundColor)
      if (colour[3] > 250) return colour
    }
    return rgba(getComputedStyle(document.documentElement).backgroundColor)
  }
  const shown = (el: Element) => (el as HTMLElement).checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getBoundingClientRect().width > 1

  let texts = 0
  let lowest = 21
  let smallest = 99
  for (const el of scope.querySelectorAll('*')) {
    const own = [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent!.trim())
    if (!own || !shown(el) || el.closest('.visually-hidden, option')) continue
    texts++
    const style = getComputedStyle(el)
    const [a, b] = [light(rgba(style.color)), light(ground(el))].sort((x, y) => y - x)
    const contrast = (a + 0.05) / (b + 0.05)
    lowest = Math.min(lowest, contrast)
    if (parseFloat(style.fontSize) < 11 && !el.closest('[aria-hidden]')) faults.push(`${name(el)} is too small: ${style.fontSize}`)
    smallest = Math.min(smallest, parseFloat(style.fontSize))
    const large = parseFloat(style.fontSize) >= 24 || (parseFloat(style.fontSize) >= 18.6 && Number(style.fontWeight) >= 700)
    if (contrast < (large ? 3 : 4.5)) faults.push(`${name(el)} is hard to read: contrast ${contrast.toFixed(1)}`)
    const html = el as HTMLElement
    if (style.overflow === 'visible' && html.scrollWidth > html.clientWidth + 1 && html.clientWidth > 0) faults.push(`${name(el)} runs out of its box by ${html.scrollWidth - html.clientWidth} pixels`)
  }

  let controls = 0
  for (const el of scope.querySelectorAll('button, a, select, input:not([type=radio], [type=file])')) {
    if (!shown(el)) continue
    controls++
    const box = el.getBoundingClientRect()
    // What is in a row that scrolls sideways can be reached there.
    const scrolls = el.parentElement?.closest('.rail') && getComputedStyle(el.closest('.rail')!).overflowX === 'auto' && !el.matches('.rail-foot')
    if (scrolls) continue
    if (box.left < -1 || box.right > innerWidth + 1) faults.push(`${name(el)} is partly off the page`)
    const [x, y] = [box.left + box.width / 2, box.top + box.height / 2]
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue
    const top = document.elementFromPoint(x, y)
    // What sticks to the top is over the page on purpose.
    if (top && !el.contains(top) && !top.contains(el) && !top.closest('.command, .dialog-head')) faults.push(`${name(el)} is under ${name(top)}`)
  }

  let logos = 0
  for (const plate of scope.querySelectorAll('.mark.app')) {
    if (!shown(plate)) continue
    logos++
    const picture = plate.querySelector('img')!
    const box = picture.getBoundingClientRect()
    if (!picture.naturalWidth) faults.push(`The logo ${picture.src} did not load`)
    if (box.width < 10 || Math.abs(box.width - box.height) > 1) faults.push(`The logo ${picture.src} is ${box.width} by ${box.height}`)
    const colour = rgba(getComputedStyle(plate).backgroundColor).slice(0, 3).join()
    if (colour !== (plate.hasAttribute('data-black') ? '0,0,0' : '255,255,255')) faults.push(`The logo ${picture.src} stands on ${colour}`)
  }

  const inRow = (selector: string) => {
    const tops = [...document.querySelectorAll(selector)].map((el) => Math.round(el.getBoundingClientRect().top))
    return tops.length ? tops.filter((top) => top === tops[0]).length : 0
  }
  const feed = document.querySelector('.feed')
  const facts = [
    `${innerWidth}x${innerHeight}`,
    `${texts} texts, lowest contrast ${lowest.toFixed(1)}, body ${getComputedStyle(document.body).fontSize}, smallest ${smallest}px`,
    `${controls} controls`,
    `${logos} logos`,
    ...(document.querySelector('.home') ? [`workspaces in a row: ${inRow('.workspace')}`, `sites in a row: ${inRow('.sites li')}`, `digest starts at ${Math.round((document.querySelector('.digest')?.getBoundingClientRect().top ?? 0) + scrollY)}`, `feed starts at ${Math.round((feed?.getBoundingClientRect().top ?? 0) + scrollY)}`] : []),
  ].join(', ')
  return { faults: [...new Set(faults)], facts }
}
