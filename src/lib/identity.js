const ONBOARDED_KEY = 'padelboys.onboarded'

export function sanitizeUsername(input) {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 9)
}

export function hasSeenOnboarding() {
  return localStorage.getItem(ONBOARDED_KEY) === '1'
}

export function markOnboardingSeen() {
  localStorage.setItem(ONBOARDED_KEY, '1')
}

const TOUR_KEY = 'padelboys.tour'

export function hasSeenTour() {
  return localStorage.getItem(TOUR_KEY) === '1'
}

export function markTourSeen() {
  localStorage.setItem(TOUR_KEY, '1')
}

const PUSH_PROMPT_KEY = 'padelboys.pushPromptSnoozedAt'
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000

export function isPushPromptSnoozed(now = Date.now()) {
  return now - Number(localStorage.getItem(PUSH_PROMPT_KEY) ?? 0) < SNOOZE_MS
}

export function snoozePushPrompt(now = Date.now()) {
  localStorage.setItem(PUSH_PROMPT_KEY, String(now))
}
