import {
  BrainCircuitIcon,
  ClipboardListIcon,
  CpuIcon,
  ImageDownIcon,
  type LucideIcon,
  QrCodeIcon,
  SendIcon,
  SlidersHorizontalIcon,
  WindIcon,
} from 'lucide-react'

/**
 * Icons an Entry may use, keyed by Lucide name. Keyed by icon rather than slug,
 * so the client bundle never learns which Private or Unlisted entries exist.
 * Add the icon here when a new Entry needs one.
 */
export const entryIcons = {
  'brain-circuit': BrainCircuitIcon,
  'clipboard-list': ClipboardListIcon,
  cpu: CpuIcon,
  'image-down': ImageDownIcon,
  'qr-code': QrCodeIcon,
  send: SendIcon,
  'sliders-horizontal': SlidersHorizontalIcon,
  wind: WindIcon,
} satisfies Record<string, LucideIcon>

export type EntryIconName = keyof typeof entryIcons
