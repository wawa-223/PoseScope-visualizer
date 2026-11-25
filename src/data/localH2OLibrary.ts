export interface LocalH2OCatalogItem {
  id: string
  group: string
  take: string
  fps: number
  frames: number
  duration: number
  capabilities: Record<string, boolean>
  actions: { label: string; frames: number }[]
}

export async function fetchLocalH2OCatalog() {
  const response = await fetch('/__h2o/catalog.json', { cache: 'no-store' })
  if (!response.ok) throw new Error(`Local H2O catalog returned ${response.status}.`)
  const catalog = await response.json() as LocalH2OCatalogItem[]
  return catalog.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
}
