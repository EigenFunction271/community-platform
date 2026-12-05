import { describe, expect, it } from 'vitest';
import { defaultConfig, toggleModule, validateConfig } from '../shared/community.ts';
import { emptyEvent, validateEvent } from '../shared/features.ts';
import { applyEventTemplate, emptyEventPlan, eventTemplateIds, eventTemplates, validateEventPlan } from '../shared/event-templates.ts';
import { emptyEventNote, noteAudiences, validateEventNote } from '../shared/event-space.ts';

function event() {
  return { ...emptyEvent(), id: 'event-a', title: 'Community build session', startsAt: '2026-12-10T10:00:00Z', endsAt: '2026-12-10T12:00:00Z', registrationUrl: 'https://example.test/register', revision: 3 };
}

describe('event template choices and existing installations', () => {
  it('offers six starting formats without sharing mutable setup choices', () => {
    expect(eventTemplateIds).toHaveLength(6);
    expect(new Set(eventTemplateIds).size).toBe(6);
    const first = defaultConfig();
    first.eventTemplates!.pop();
    expect(defaultConfig().eventTemplates).toEqual([...eventTemplateIds]);
    for (const id of eventTemplateIds) {
      const applied = applyEventTemplate(event(), id, ['projects', 'readings', 'feedback']);
      expect(applied.plan?.template).toBe(id);
      expect(applied.plan?.audience).toBeTruthy();
      expect(applied.plan?.prerequisites).toBeTruthy();
      expect(applied.plan?.participation).toBeTruthy();
      expect(validateEvent(applied).plan).toEqual(applied.plan);
    }
  });

  it('keeps old settings and events valid without enabling new modules', () => {
    const { eventTemplates: _, ...legacy } = defaultConfig();
    const validated = validateConfig(legacy, 'supabase');
    expect(validated.eventTemplates).toBeUndefined();
    expect(validated.modules).toEqual(legacy.modules);
    expect(validateEvent(event()).plan).toBeUndefined();
    expect(validateConfig({ ...legacy, eventTemplates: [] }).eventTemplates).toEqual([]);
    expect(() => validateConfig({ ...legacy, eventTemplates: ['workshop', 'workshop'] })).toThrow();
    expect(() => validateConfig({ ...legacy, eventTemplates: ['unknown'] })).toThrow();
  });

  it.each(['sessions', 'readings', 'feedback'] as const)('%s needs Events and turns off when Events turns off', module => {
    const base = { ...defaultConfig(), modules: [] };
    const enabled = toggleModule(base, module, true);
    expect(enabled.modules).toContain('events');
    expect(enabled.modules).toContain(module);
    expect(() => validateConfig({ ...base, modules: [module] })).toThrow('needs');
    expect(toggleModule(enabled, 'events', false).modules).not.toContain(module);
  });

  it('keeps the existing project dependency on Profiles', () => {
    const base = { ...defaultConfig(), modules: [] };
    expect(toggleModule(base, 'projects', true).modules).toEqual(['profiles', 'projects']);
    expect(() => validateConfig({ ...base, modules: ['events', 'projects'] })).toThrow('needs');
  });
});

describe('applying event defaults', () => {
  it('preserves event identity, dates, publication, source link, and edited planning details', () => {
    const original = { ...event(), published: true, plan: { ...emptyEventPlan(), topic: 'Accessible agent tools', audience: 'Local beginners', prerequisites: 'Bring a sample task', participation: 'Work in pairs', host: 'Community host', cohosts: ['Partner community'], relatedEventIds: ['event-b'] } };
    const before = structuredClone(original);
    const applied = applyEventTemplate(original, 'workshop', ['projects', 'feedback']);
    const { plan, ...unchanged } = applied;
    const { plan: oldPlan, ...oldEvent } = original;
    expect(unchanged).toEqual(oldEvent);
    expect(plan).toMatchObject({ topic: oldPlan.topic, audience: oldPlan.audience, prerequisites: oldPlan.prerequisites, participation: oldPlan.participation, host: oldPlan.host, cohosts: oldPlan.cohosts, relatedEventIds: oldPlan.relatedEventIds });
    expect(original).toEqual(before);
    expect(plan?.tools).toEqual(['projects', 'feedback']);
  });

  it('uses only enabled tools and never changes the community module settings', () => {
    const modules = ['events', 'profiles', 'feedback'];
    const applied = applyEventTemplate(event(), 'creative-jam', modules);
    expect(applied.plan?.tools).toEqual(['feedback']);
    expect(modules).toEqual(['events', 'profiles', 'feedback']);
    expect(applyEventTemplate(event(), 'hackathon', []).plan?.tools).toEqual([]);
    expect(applyEventTemplate(event(), 'paper-club', ['readings']).plan?.participation).toBe(eventTemplates['paper-club'].participation);
  });
});

describe('event plan input boundary', () => {
  it('accepts up to twelve distinct directional links and generic provider-independent IDs', () => {
    const plan = validateEventPlan({ ...emptyEventPlan(), relatedEventIds: Array.from({ length: 12 }, (_, i) => `related-${i}`), cohosts: Array.from({ length: 8 }, (_, i) => `Community ${i}`) });
    expect(plan.relatedEventIds).toHaveLength(12);
    expect(validateEvent({ ...event(), plan }).plan).toEqual(plan);
  });

  it('rejects duplicate links after trimming, self-links, unsupported tools, and excess metadata', () => {
    expect(() => validateEventPlan({ ...emptyEventPlan(), relatedEventIds: ['event-b', ' event-b '] })).toThrow();
    expect(() => validateEvent({ ...event(), plan: { ...emptyEventPlan(), relatedEventIds: ['event-a'] } })).toThrow();
    expect(() => validateEventPlan({ ...emptyEventPlan(), relatedEventIds: Array.from({ length: 13 }, (_, i) => `related-${i}`) })).toThrow();
    expect(() => validateEventPlan({ ...emptyEventPlan(), tools: ['email'] })).toThrow();
    expect(() => validateEventPlan({ ...emptyEventPlan(), tools: ['projects', 'projects'] })).toThrow();
    expect(() => validateEventPlan({ ...emptyEventPlan(), cohosts: ['Community', ' Community '] })).toThrow();
    expect(() => validateEventPlan({ ...emptyEventPlan(), topic: 'x'.repeat(161) })).toThrow();
    expect(() => validateEventPlan({ ...emptyEventPlan(), owner: true })).toThrow();
  });
});

describe('event entry input boundary', () => {
  it('starts projects and readings private and feedback visible only to organizers', () => {
    expect(emptyEventNote('event-a', 'project').audience).toBe('private');
    expect(emptyEventNote('event-a', 'reading').audience).toBe('private');
    expect(emptyEventNote('event-a', 'feedback').audience).toBe('organizers');
  });

  it.each(noteAudiences)('preserves an explicit %s audience without adding attendance fields', audience => {
    const note = validateEventNote({ ...emptyEventNote('event-a', 'project'), title: 'Working demo', body: 'What I tried', url: 'https://example.test/demo', repositoryUrl: 'https://github.com/example/project', audience });
    expect(note.audience).toBe(audience);
    expect(note).not.toHaveProperty('confirmed');
    expect(note).not.toHaveProperty('checkedIn');
    expect(note.repositoryUrl).toBe('https://github.com/example/project');
  });

  it('allows optional HTTPS links and enforces title, body, ID, link, and revision limits', () => {
    const note = { ...emptyEventNote('e'.repeat(100), 'project'), id: 'n'.repeat(100), title: 't'.repeat(160), body: 'b'.repeat(4000), url: 'https://example.test/' + 'x'.repeat(479), revision: 4 };
    expect(validateEventNote(note)).toEqual(note);
    expect(validateEventNote({ ...emptyEventNote('event-a', 'reading'), title: 'Discussion question', body: '', url: '' }).url).toBe('');
    for (const changed of [{ title: '' }, { title: 't'.repeat(161) }, { body: 'b'.repeat(4001) }, { eventId: '' }, { eventId: 'e'.repeat(101) }, { id: '' }, { id: 'n'.repeat(101) }, { revision: -1 }, { revision: 0.5 }, { url: 'https://example.test/' + 'x'.repeat(481) }]) expect(() => validateEventNote({ ...note, ...changed })).toThrow();
  });

  it.each(['http://example.test', 'javascript:alert(1)', 'data:text/plain,hello', 'https://user:password@example.test', 'not a URL'])('rejects unsafe URL %s', url => {
    const note = { ...emptyEventNote('event-a', 'project'), title: 'A link' };
    expect(() => validateEventNote({ ...note, url })).toThrow();
    expect(() => validateEventNote({ ...note, repositoryUrl: url })).toThrow();
  });

  it('restricts repository links to projects and rejects role or audience injection', () => {
    for (const kind of ['reading', 'feedback'] as const) expect(() => validateEventNote({ ...emptyEventNote('event-a', kind), title: 'Entry', repositoryUrl: 'https://github.com/example/repo' })).toThrow();
    const note = { ...emptyEventNote('event-a', 'project'), title: 'Entry' };
    for (const changed of [{ audience: 'everyone' }, { kind: 'attendance' }, { owner: true }, { confirmed: true }]) expect(() => validateEventNote({ ...note, ...changed })).toThrow();
  });
});
