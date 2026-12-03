export interface LocalH2OCatalogItem {
  id: string
  dataset: string
  datasetKey: string
  baseUrl: string
  group: string
  take: string
  fps: number
  frames: number
  duration: number
  capabilities: Record<string, boolean>
  actions: { label: string; frames: number }[]
}

export async function fetchLocalH2OCatalog() {
  const response = await fetch('/__datasets/catalog.json', { cache: 'no-store' })
  if (!response.ok) throw new Error(`Local dataset catalog returned ${response.status}.`)
  const catalog = await response.json() as LocalH2OCatalogItem[]
  return catalog.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
}
