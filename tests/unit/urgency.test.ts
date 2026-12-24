import { describe, expect, it } from 'vitest'
import { computeFinance } from '@/domain/finance'
import type { Item } from '@/domain/types'
import { computeUrgency } from '@/domain/urgency'
import { makeItem, payBalance, payDeposit, yuan } from '../support/factories'

function urgency(item: Item, instant: string) {
  return computeUrgency(item, computeFinance(item), new Date(instant))
}

describe('acceptance 11: deadlines', () => {
  it('uses the four stages at the right day counts', () => {
    const noon = '2026-12-10T04:00:00Z' // 12:00 on 10 December in Shanghai
    const at = (deadline: string) => urgency(makeItem({ deadline }), noon)
    expect(at('2026-12-18')).toMatchObject({ level: 'NORMAL', daysLeft: 8, highlight: false })
    expect(at('2026-12-17')).toMatchObject({ level: 'UPCOMING', daysLeft: 7, highlight: true })
    expect(at('2026-12-16')).toMatchObject({ level: 'UPCOMING', daysLeft: 6, highlight: false })
    expect(at('2026-12-13')).toMatchObject({ level: 'UPCOMING', daysLeft: 3, highlight: true })
    expect(at('2026-12-11')).toMatchObject({ level: 'UPCOMING', daysLeft: 1, highlight: true })
    expect(at('2026-12-10')).toMatchObject({ level: 'TODAY', daysLeft: 0, highlight: true })
    expect(at('2026-12-09')).toMatchObject({ level: 'OVERDUE', daysLeft: -1, highlight: true })
  })

  it('stays valid through the last second of the deadline day', () => {
    const item = makeItem({ deadline: '2026-12-31' })
    expect(urgency(item, '2026-12-31T15:59:59.999Z').level).toBe('TODAY')
    expect(urgency(item, '2026-12-31T16:00:00.000Z')).toMatchObject({ level: 'OVERDUE', daysLeft: -1 })
  })

  it('counts whole calendar days even one second before midnight', () => {
    // Two seconds apart, yet one calendar day apart.
    const item = makeItem({ deadline: '2026-12-24' })
    expect(urgency(item, '2026-12-23T15:59:59Z').daysLeft).toBe(1)
    expect(urgency(item, '2026-12-23T16:00:01Z').daysLeft).toBe(0)
  })

  it('handles leap days', () => {
    const item = makeItem({ deadline: '2028-02-29' })
    expect(urgency(item, '2028-02-28T04:00:00Z').daysLeft).toBe(1)
    expect(urgency(item, '2028-02-29T04:00:00Z').level).toBe('TODAY')
    expect(urgency(item, '2028-03-01T04:00:00Z')).toMatchObject({ level: 'OVERDUE', daysLeft: -1 })
  })

  it('is not shifted by daylight-saving changes', () => {
    // US clocks jump forward on 14 March 2027, so that day has only 23 hours.
    const item = makeItem({ timeZone: 'America/New_York', deadline: '2027-03-15' })
    expect(urgency(item, '2027-03-14T04:59:00Z')).toMatchObject({ today: '2027-03-13', daysLeft: 2 })
    expect(urgency(item, '2027-03-14T05:01:00Z')).toMatchObject({ today: '2027-03-14', daysLeft: 1 })
    expect(urgency(item, '2027-03-15T04:01:00Z')).toMatchObject({ today: '2027-03-15', level: 'TODAY' })
  })

  it('follows the seller, not the device', () => {
    // The same instant: already the 24th in Tokyo, still the 23rd in New York.
    const instant = '2026-12-23T16:00:00Z'
    const deadline = '2026-12-23'
    expect(urgency(makeItem({ deadline, timeZone: 'Asia/Tokyo' }), instant).level).toBe('OVERDUE')
    expect(urgency(makeItem({ deadline, timeZone: 'America/New_York' }), instant).level).toBe('TODAY')
  })

  it('never calls an unknown amount overdue', () => {
    const past = '2026-12-01'
    const instant = '2026-12-23T04:00:00Z'
    expect(urgency(makeItem({ price: null, deadline: past }), instant).level).toBe('VERIFY')
    expect(urgency(makeItem({ deposit: null, deadline: past }), instant).level).toBe('VERIFY')
    expect(urgency(makeItem({ price: null, deadline: '2026-12-25' }), instant).level).toBe('UPCOMING')
  })

  it('has no status without a deadline', () => {
    expect(urgency(makeItem({ deadline: null }), '2026-12-23T04:00:00Z')).toMatchObject({
      level: 'UNSCHEDULED',
      daysLeft: null,
      highlight: false,
    })
  })

  it('goes quiet once the balance is settled, even past the deadline', () => {
    const item = payBalance(payDeposit(makeItem({ deadline: '2026-12-01' }), yuan(300)), yuan(700))
    expect(urgency(item, '2026-12-23T04:00:00Z').level).toBe('CLEAR')
  })

  it('goes quiet when no balance was ever required', () => {
    const item = makeItem({ price: yuan(300), deposit: yuan(300), deadline: '2026-12-01' })
    expect(urgency(item, '2026-12-23T04:00:00Z').level).toBe('CLEAR')
  })
})
