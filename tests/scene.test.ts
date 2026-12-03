// @vitest-environment node
import { describe, expect, it } from 'vitest'

describe('title sky', () => {
  it('maps the local hour to a time of day', async () => {
    const { skyFor } = await import('../src/ui/scene')
    expect([4, 5, 8, 9, 16, 17, 19, 20, 23, 0].map(skyFor)).toEqual(['night', 'dawn', 'dawn', 'day', 'day', 'dusk', 'dusk', 'night', 'night', 'night'])
  })
})
